// Regenerates every word's meaning, trigger and examples with the
// single-sense generator (src/lib/wordEntry.ts), in place, so word ids and
// everything pointing at them (vault saves, review history) are kept.
//
// Three steps, so the new content is checked before anything is written:
//
//   node --env-file=.env.local scripts/regenerate-words.ts generate [--prod] [--file out.json] [--model id] [--delay ms] [--limit n]
//   node --env-file=.env.local scripts/regenerate-words.ts review   [--prod] [--file out.json] [--reviewer id] [--model id]
//   node --env-file=.env.local scripts/regenerate-words.ts apply    [--prod] [--file out.json]
//
// `review` has a stronger model check every card (right meaning, natural
// examples) and regenerates rejected ones with the reviewer's feedback.
// `apply` skips cards still rejected, so those words keep their old content.
//
// `generate` is resumable: rerunning it skips words already in the file, so
// a run cut short (rate limit, out of credit) can just be started again.
// --model picks a DeepInfra model id; --delay paces requests (ms).
// Without --prod both steps use the dev deployment from .env.local.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createDeepInfra } from "@ai-sdk/deepinfra";
import { MODELS } from "../src/app/consts.ts";
import {
  generateEntry,
  reviewEntry,
  type WordEntry,
} from "../src/lib/wordEntry.ts";

// Runs on DeepInfra (DEEPINFRA_API_KEY), with the app's card model by default.
const DEFAULT_REVIEWER = "anthropic/claude-opus-5-5";
const REVIEW_ROUNDS = 3;
const APPLY_BATCH = 25;

type Row = WordEntry & { _id: string; word: string };
type Review = { ok: boolean; problems: string };
type Item = {
  id: string;
  word: string;
  old: WordEntry;
  new: WordEntry;
  review?: Review;
};
type Report = { deployment: string; items: Item[]; failures: string[] };

const [command, ...flags] = process.argv.slice(2);
const prod = flags.includes("--prod");
const fileFlag = flags.indexOf("--file");
const file =
  fileFlag >= 0
    ? flags[fileFlag + 1]
    : `regenerated-words.${prod ? "prod" : "dev"}.json`;
const deployment = prod ? "prod" : "dev";
const flag = (name: string) => {
  const i = flags.indexOf(name);
  return i >= 0 ? flags[i + 1] : undefined;
};
const modelId = flag("--model") ?? MODELS.card;
const delay = Number(flag("--delay") ?? 0);
// Paced runs go one at a time so the delay actually spaces out requests.
const concurrency = delay > 0 ? 1 : 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function convexRun(fn: string, args: unknown = {}) {
  const out = execFileSync(
    "npx",
    ["convex", "run", ...(prod ? ["--prod"] : []), fn, JSON.stringify(args)],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

const requireKey = () => {
  if (!process.env.DEEPINFRA_API_KEY)
    throw new Error("DEEPINFRA_API_KEY is not set");
};
const deepinfra = createDeepInfra();
const makeModel = (id: string) => deepinfra(id);

async function runPool<T>(items: T[], fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      await fn(items[next++]);
      if (delay) await sleep(delay);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
}

function load(): Report {
  if (!existsSync(file)) return { deployment, items: [], failures: [] };
  const report: Report = JSON.parse(readFileSync(file, "utf8"));
  if (report.deployment !== deployment)
    throw new Error(`${file} was generated for ${report.deployment}`);
  return report;
}

const save = (report: Report) =>
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);

async function generate() {
  requireKey();
  const rows: Row[] = convexRun("words:getWords");
  const report = load();
  const done = new Set(report.items.map((i) => i.id));
  const limit = Number(flag("--limit") ?? Number.POSITIVE_INFINITY);
  const todo = rows.filter((r) => !done.has(r._id)).slice(0, limit);
  report.failures = [];
  console.log(
    `${rows.length} words on ${deployment}, ${todo.length} to generate with ${modelId} -> ${file}`,
  );

  const model = makeModel(modelId);
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const row = todo[next++];
      try {
        const entry = await generateEntry(model, row.word);
        report.items.push({
          id: row._id,
          word: row.word,
          old: {
            meaning: row.meaning,
            trigger: row.trigger,
            examples: row.examples,
          },
          new: entry,
        });
        console.log(`ok   ${row.word}: ${entry.meaning}`);
      } catch (err) {
        report.failures.push(row.word);
        console.log(`FAIL ${row.word}: ${(err as Error).message}`);
      }
      save(report);
      if (delay) await sleep(delay);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  save(report);
  console.log(
    `\n${report.items.length}/${rows.length} generated, ${report.failures.length} failed. Review ${file}, then run "apply".`,
  );
}

async function review() {
  requireKey();
  const report = load();
  const reviewer = makeModel(flag("--reviewer") ?? DEFAULT_REVIEWER);
  const generator = makeModel(modelId);
  const todo = report.items.filter((i) => !i.review?.ok);
  console.log(`${todo.length} cards to review -> ${file}`);

  await runPool(todo, async (item) => {
    try {
      for (let round = 0; round < REVIEW_ROUNDS; round++) {
        if (round > 0 && item.review)
          item.new = await generateEntry(
            generator,
            item.word,
            item.review.problems,
          );
        item.review = await reviewEntry(reviewer, item.word, item.new);
        if (item.review.ok) break;
      }
      const { ok, problems } = item.review ?? { ok: false, problems: "" };
      console.log(ok ? `ok   ${item.word}` : `FLAG ${item.word}: ${problems}`);
    } catch (err) {
      console.log(`FAIL ${item.word}: ${(err as Error).message}`);
    }
    save(report);
  });

  const flagged = report.items.filter((i) => !i.review?.ok);
  console.log(
    `\n${report.items.length - flagged.length}/${report.items.length} cards passed.` +
      (flagged.length
        ? ` Still flagged (apply skips these): ${flagged.map((i) => i.word).join(", ")}`
        : ""),
  );
}

function apply() {
  const report = load();
  // Unreviewed or rejected cards are skipped; those words keep old content.
  const items = report.items.filter((i) => i.review?.ok);
  const skipped = report.items.length - items.length;
  if (!items.length) throw new Error(`Nothing reviewed and passed in ${file}`);
  if (skipped) console.log(`Skipping ${skipped} cards that didn't pass review`);
  let patched = 0;
  for (let i = 0; i < items.length; i += APPLY_BATCH) {
    const updates = items.slice(i, i + APPLY_BATCH).map((item) => ({
      id: item.id,
      ...item.new,
    }));
    patched += convexRun("words:setContent", { updates });
    console.log(`${patched}/${items.length} written`);
  }
  console.log(`Done: ${patched} words updated on ${deployment}.`);
}

if (command === "generate") await generate();
else if (command === "review") await review();
else if (command === "apply") apply();
else {
  console.log(
    "Usage: regenerate-words.ts generate|review|apply [--prod] [--file f]",
  );
  process.exit(1);
}
