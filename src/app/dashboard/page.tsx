"use client";

import { SignInButton, useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Flame, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import PageShell, { panel } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { CUSTOM_DECK_KEY, type DeckWord, localDay } from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import { type WordStatus, wordStatus } from "../../../convex/srs";

const HEATMAP_WEEKS = 53;
/** Fewer weeks on phones so the heatmap fits without scrolling sideways. */
const HEATMAP_WEEKS_MOBILE = 17;
const GOAL_KEY = "lexit:dailyGoal";

const STATUS_META: { id: WordStatus; label: string; color: string }[] = [
  { id: "new", label: "New", color: "var(--series-new)" },
  { id: "learning", label: "Learning", color: "var(--series-learning)" },
  { id: "mastered", label: "Mastered", color: "var(--series-mastered)" },
];

const heading =
  "text-[11px] font-sans font-medium uppercase tracking-wider text-zinc-500";

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return localDay(d);
}

function formatDay(day: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T00:00:00`).toLocaleDateString(undefined, opts);
}

/** Review-count bucket for the heatmap (0 = no reviews). */
function bucket(count: number) {
  if (count === 0) return 0;
  if (count <= 3) return 1;
  if (count <= 8) return 2;
  if (count <= 15) return 3;
  return 4;
}
const BUCKET_LABELS = ["None", "1–3", "4–8", "9–15", "16+"];

function Tile({
  label,
  value,
  detail,
  children,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={`${panel} min-w-0 p-4 sm:p-5 flex flex-col gap-1.5`}>
      <p className={heading}>{label}</p>
      <p className="text-[34px] sm:text-4xl leading-none tracking-tight tabular-nums">
        {value}
      </p>
      {detail && <p className="text-sm leading-snug text-zinc-500">{detail}</p>}
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const userId = user?.id;

  const overview = useQuery(
    api.study.getStatsOverview,
    userId ? { userId } : "skip",
  );
  const vault = useQuery(
    api.study.getStudyDeck,
    userId ? { userId, scope: "vault" } : "skip",
  ) as DeckWord[] | undefined;

  const [goal, setGoal] = useState(10);
  useEffect(() => {
    const saved = Number(localStorage.getItem(GOAL_KEY));
    if (saved > 0) setGoal(saved);
  }, []);

  const [now] = useState(() => Date.now());
  const today = localDay(new Date(now));
  const [hoverDay, setHoverDay] = useState<string | null>(null);
  const [hoverBar, setHoverBar] = useState<number | null>(null);
  const [heatWeeks, setHeatWeeks] = useState(HEATMAP_WEEKS);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () =>
      setHeatWeeks(mq.matches ? HEATMAP_WEEKS : HEATMAP_WEEKS_MOBILE);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const counts = useMemo(
    () => new Map((overview?.logs ?? []).map((l) => [l.day, l])),
    [overview],
  );

  // Streaks: current (alive until today ends) and best ever.
  const { streak, best } = useMemo(() => {
    const active = (d: string) => (counts.get(d)?.count ?? 0) > 0;
    let day = active(today) ? today : addDays(today, -1);
    let current = 0;
    while (active(day)) {
      current++;
      day = addDays(day, -1);
    }
    const days = [...counts.keys()].filter(active).sort();
    let longest = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of days) {
      run = prev && addDays(prev, 1) === d ? run + 1 : 1;
      longest = Math.max(longest, run);
      prev = d;
    }
    return { streak: current, best: longest };
  }, [counts, today]);

  // Recall over the last 30 days, from logs that recorded ratings.
  const recall = useMemo(() => {
    const since = addDays(today, -29);
    let remembered = 0;
    let total = 0;
    let reviews = 0;
    for (const l of overview?.logs ?? []) {
      if (l.day < since) continue;
      reviews += l.count;
      remembered += l.good + l.hard;
      total += l.good + l.hard + l.forgot;
    }
    return {
      pct: total ? Math.round((remembered / total) * 100) : null,
      reviews,
    };
  }, [overview, today]);

  // Heatmap columns: weeks (Sunday first), oldest on the left.
  const weeks = useMemo(() => {
    const todayDate = new Date(`${today}T00:00:00`);
    const start = addDays(today, -(heatWeeks - 1) * 7 - todayDate.getDay());
    const cols: { day: string; future: boolean }[][] = [];
    for (let w = 0; w < heatWeeks; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const day = addDays(start, w * 7 + d);
        col.push({ day, future: day > today });
      }
      cols.push(col);
    }
    return cols;
  }, [today, heatWeeks]);

  // Reviews due on each of the next 7 days (overdue counts toward today).
  const upcoming = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    const tally = days.map(() => 0);
    for (const r of overview?.reviews ?? []) {
      const due = localDay(new Date(r.dueAt));
      const idx = due <= today ? 0 : days.indexOf(due);
      if (idx >= 0) tally[idx]++;
    }
    return days.map((day, i) => ({ day, count: tally[i] }));
  }, [overview, today]);
  const maxUpcoming = Math.max(1, ...upcoming.map((u) => u.count));

  const mastery = useMemo(() => {
    const c: Record<WordStatus, number> = { new: 0, learning: 0, mastered: 0 };
    for (const w of vault ?? []) c[wordStatus(w.review)]++;
    return c;
  }, [vault]);
  const vaultTotal = vault?.length ?? 0;

  const hardest = useMemo(
    () =>
      [...(overview?.reviews ?? [])]
        .filter((r) => r.lapses > 0 || r.ease < 2.3)
        .sort((a, b) => b.lapses - a.lapses || a.ease - b.ease)
        .slice(0, 8),
    [overview],
  );

  const practiceHardest = () => {
    sessionStorage.setItem(
      CUSTOM_DECK_KEY,
      JSON.stringify(hardest.map((h) => h.wordId)),
    );
    router.push("/flashcard?deck=custom");
  };

  if (isLoaded && !user) {
    return (
      <PageShell>
        <div
          className={`${panel} h-full flex flex-col items-center justify-center gap-3 text-center p-6`}
        >
          <h1 className="text-3xl">Your progress</h1>
          <p className="text-zinc-500 max-w-sm">
            Sign in to track your streak, recall rate and how many words you've
            mastered.
          </p>
          <SignInButton>
            <Button>Sign In</Button>
          </SignInButton>
        </div>
      </PageShell>
    );
  }

  const loading = !overview || !vault;
  const todayCount = counts.get(today)?.count ?? 0;
  const hovered = hoverDay ? counts.get(hoverDay) : undefined;

  return (
    <PageShell>
      <div className="viz-root h-full overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col gap-4 pb-2">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2 pt-2 sm:pt-1 pb-1 sm:pb-0">
          <h1 className="text-4xl sm:text-3xl leading-none">Dashboard</h1>
          <p className="text-sm text-zinc-500">
            {user?.firstName ? `Hi ${user.firstName} — ` : ""}here's how your
            vocabulary is growing.
          </p>
        </div>
        {/* Headline numbers */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Tile
            label="Streak"
            value={
              <span className="flex items-center gap-2">
                {loading ? "–" : streak}
                <Flame
                  size={26}
                  className={streak > 0 ? "text-orange-500" : "text-zinc-300"}
                />
              </span>
            }
            detail={loading ? " " : `days in a row · best ${best}`}
          />
          <Tile
            label="Today"
            value={loading ? "–" : todayCount}
            detail={`of ${goal} reviews goal`}
          >
            <div className="mt-1 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-zinc-900 dark:bg-white"
                style={{
                  width: `${Math.min(100, (todayCount / goal) * 100)}%`,
                }}
              />
            </div>
          </Tile>
          <Tile
            label="Recall · 30 days"
            value={loading || recall.pct === null ? "–" : `${recall.pct}%`}
            detail={
              loading
                ? " "
                : recall.pct === null
                  ? "Rate a few cards to see this"
                  : `remembered · ${recall.reviews} reviews`
            }
          />
          <Tile
            label="Mastered"
            value={loading ? "–" : mastery.mastered}
            detail={loading ? " " : `of ${vaultTotal} words in your vault`}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Activity heatmap */}
          <section
            className={`${panel} min-w-0 p-4 sm:p-5 lg:col-span-2 flex flex-col gap-3`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={heading}>
                Daily reviews ·{" "}
                {heatWeeks === HEATMAP_WEEKS ? "last 12 months" : "last 4 months"}
              </h2>
              <p
                className="text-sm text-zinc-500 tabular-nums"
                aria-live="polite"
              >
                {hoverDay
                  ? `${formatDay(hoverDay, { weekday: "short", month: "short", day: "numeric" })} · ${hovered?.count ?? 0} review${hovered?.count === 1 ? "" : "s"}`
                  : "Tap a day"}
              </p>
            </div>
            <div className="overflow-x-auto no-scrollbar">
              <div className="sm:min-w-[560px] flex flex-col gap-1">
                {/* Month labels above the first week of each month */}
                <div
                  className="grid gap-[3px] text-[10px] font-sans text-zinc-500"
                  style={{
                    gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                  }}
                >
                  {weeks.map((col, i) => {
                    const first = col[0].day;
                    const prev = i > 0 ? weeks[i - 1][0].day : null;
                    const showMonth =
                      i > 0 && prev?.slice(0, 7) !== first.slice(0, 7);
                    return (
                      <span key={first} className="whitespace-nowrap">
                        {showMonth ? formatDay(first, { month: "short" }) : ""}
                      </span>
                    );
                  })}
                </div>
                <div
                  className="grid gap-[3px]"
                  style={{
                    gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                  }}
                  onMouseLeave={() => setHoverDay(null)}
                  role="img"
                  aria-label="Reviews per day"
                >
                  {weeks.map((col) => (
                    <div key={col[0].day} className="flex flex-col gap-[3px]">
                      {col.map(({ day, future }) => {
                        const count = counts.get(day)?.count ?? 0;
                        return (
                          <button
                            key={day}
                            type="button"
                            disabled={future}
                            onMouseEnter={() => setHoverDay(day)}
                            onFocus={() => setHoverDay(day)}
                            onClick={() => setHoverDay(day)}
                            aria-label={`${day}: ${count} reviews`}
                            className={`w-full aspect-square rounded-[3px] ${
                              future ? "opacity-0" : ""
                            } ${day === hoverDay ? "ring-2 ring-zinc-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-zinc-950" : ""}`}
                            style={{
                              background: `var(--seq-${bucket(count)})`,
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-sans text-zinc-500">
              Less
              {[0, 1, 2, 3, 4].map((b) => (
                <span
                  key={b}
                  title={`${BUCKET_LABELS[b]} reviews`}
                  className="size-3 rounded-[3px]"
                  style={{ background: `var(--seq-${b})` }}
                />
              ))}
              More
            </div>
          </section>

          {/* Upcoming reviews */}
          <section className={`${panel} min-w-0 p-4 sm:p-5 flex flex-col gap-3`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={heading}>Due · next 7 days</h2>
              <p className="text-sm text-zinc-500 tabular-nums">
                {hoverBar !== null
                  ? `${hoverBar === 0 ? "Today" : formatDay(upcoming[hoverBar].day, { weekday: "long" })} · ${upcoming[hoverBar].count}`
                  : `${upcoming.reduce((s, u) => s + u.count, 0)} total`}
              </p>
            </div>
            <fieldset
              className="flex-1 min-h-32 flex items-end gap-2 border-0 border-b border-zinc-200 dark:border-zinc-800 m-0 p-0"
              onMouseLeave={() => setHoverBar(null)}
              aria-label="Reviews due on each of the next 7 days"
            >
              {upcoming.map((u, i) => (
                <button
                  key={u.day}
                  type="button"
                  onMouseEnter={() => setHoverBar(i)}
                  onFocus={() => setHoverBar(i)}
                  onClick={() => setHoverBar(i)}
                  aria-label={`${u.day}: ${u.count} due`}
                  className="flex-1 h-full flex flex-col justify-end items-center gap-1 cursor-default"
                >
                  <span className="text-xs font-sans text-zinc-500 tabular-nums">
                    {u.count || ""}
                  </span>
                  <span
                    className="w-full max-w-8 rounded-t-[4px] transition-opacity"
                    style={{
                      height: `${(u.count / maxUpcoming) * 100}%`,
                      minHeight: u.count ? 4 : 0,
                      background: "var(--bar)",
                      opacity: hoverBar === null || hoverBar === i ? 1 : 0.45,
                    }}
                  />
                </button>
              ))}
            </fieldset>
            <div className="flex gap-2 -mt-1">
              {upcoming.map((u, i) => (
                <span
                  key={u.day}
                  className="flex-1 text-center text-xs font-sans text-zinc-500"
                >
                  {i === 0 ? "Today" : formatDay(u.day, { weekday: "short" })}
                </span>
              ))}
            </div>
          </section>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Vault mastery */}
          <section className={`${panel} min-w-0 p-4 sm:p-5 flex flex-col gap-4`}>
            <h2 className={heading}>Your vault</h2>
            {vaultTotal === 0 ? (
              <p className="text-zinc-500">
                No words yet.{" "}
                <Link href="/add-word" className="underline">
                  Add one
                </Link>
              </p>
            ) : (
              <>
                <div
                  className="flex h-4 gap-[2px]"
                  role="img"
                  aria-label={STATUS_META.map(
                    (s) => `${s.label}: ${mastery[s.id]}`,
                  ).join(", ")}
                >
                  {STATUS_META.filter((s) => mastery[s.id] > 0).map((s) => (
                    <span
                      key={s.id}
                      title={`${s.label}: ${mastery[s.id]}`}
                      className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
                      style={{
                        width: `${(mastery[s.id] / vaultTotal) * 100}%`,
                        background: s.color,
                      }}
                    />
                  ))}
                </div>
                <ul className="flex flex-col gap-2">
                  {STATUS_META.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ background: s.color }}
                        />
                        {s.label}
                      </span>
                      <span className="tabular-nums text-zinc-600 dark:text-zinc-400">
                        {mastery[s.id]}
                        <span className="ml-2 text-xs font-sans text-zinc-400">
                          {Math.round((mastery[s.id] / vaultTotal) * 100)}%
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs font-sans text-zinc-500">
                  Mastered = next review is 3+ weeks away.
                </p>
              </>
            )}
          </section>

          {/* Hardest words */}
          <section
            className={`${panel} min-w-0 p-4 sm:p-5 lg:col-span-2 flex flex-col gap-3`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className={heading}>Words you find hardest</h2>
              {hardest.length > 0 && (
                <Button
                  size="sm"
                  className="h-7 cursor-pointer"
                  onClick={practiceHardest}
                >
                  <Play size={12} /> Practice these
                </Button>
              )}
            </div>
            {hardest.length === 0 ? (
              <p className="text-zinc-500">
                {loading
                  ? "Loading..."
                  : "Nothing tricky yet — words you forget will show up here."}
              </p>
            ) : (
              <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-3.5">
                {hardest.map((h) => (
                  <li key={h.wordId} className="min-w-0">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="text-lg leading-tight truncate">
                        {h.word}
                      </span>
                      <span className="shrink-0 text-xs font-sans text-zinc-500">
                        {h.lapses > 0 ? `forgot ${h.lapses}×` : "rated hard"}
                      </span>
                    </p>
                    <p className="text-sm text-zinc-500 truncate">
                      {h.meaning}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PageShell>
  );
}
