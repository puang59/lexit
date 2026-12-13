import type { Rating } from "../../convex/srs";
import { escapeRegExp } from "./study";

export type Verdict = "correct" | "close" | "wrong";

function normalize(s: string) {
  return s.trim().toLowerCase();
}

export function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

/** Compare a typed answer with every accepted spelling. */
export function checkAnswer(typed: string, accepted: string[]): Verdict {
  const t = normalize(typed);
  if (!t) return "wrong";
  let best = Number.POSITIVE_INFINITY;
  let bestLen = 0;
  for (const a of accepted) {
    const n = normalize(a);
    if (!n) continue;
    const d = levenshtein(t, n);
    if (d < best) {
      best = d;
      bestLen = n.length;
    }
  }
  if (best === 0) return "correct";
  const tolerance = bestLen <= 4 ? 1 : 2;
  return best <= tolerance ? "close" : "wrong";
}

export const suggestedRating: Record<Verdict, Rating> = {
  correct: "good",
  close: "hard",
  wrong: "forgot",
};

/**
 * Per-character marks for the correct answer: true where the typed answer
 * matched that letter (via an edit-distance alignment).
 */
export function diffMarks(typed: string, answer: string): boolean[] {
  const a = normalize(typed);
  const b = answer.toLowerCase();
  const dp = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  const marks = new Array<boolean>(b.length).fill(false);
  let i = a.length;
  let j = b.length;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      marks[j - 1] = true;
      i--;
      j--;
    } else if (dp[i][j] === dp[i - 1][j - 1] + 1) {
      i--;
      j--;
    } else if (dp[i][j] === dp[i - 1][j] + 1) {
      i--;
    } else {
      j--;
    }
  }
  return marks;
}

/**
 * Builds a fill-in-the-blank prompt from an example sentence containing the
 * word (or one of its forms). Returns null when no example contains it.
 */
export function makeCloze(word: string, examples: string[], seed: number) {
  const regex = new RegExp(`\\b${escapeRegExp(word)}\\w*`, "i");
  const usable = examples.filter((e) => regex.test(e));
  if (usable.length === 0) return null;
  const sentence = usable[seed % usable.length];
  const match = sentence.match(regex);
  if (!match || match.index === undefined) return null;
  return {
    before: sentence.slice(0, match.index),
    after: sentence.slice(match.index + match[0].length),
    answer: match[0],
  };
}

/** Small stable hash so a card keeps the same mode/sentence across renders. */
export function hashString(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
