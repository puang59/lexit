"use client";

import { SignInButton, useUser } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { Flame } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import StudyCard, { type CardMode } from "@/components/flashcard/StudyCard";
import PageShell, { panel } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { hashString } from "@/lib/answer";
import {
  buildQueue,
  CUSTOM_DECK_KEY,
  type DeckWord,
  localDay,
} from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { Rating } from "../../../convex/srs";

type Scope = "vault" | "all";
type StudyMode = CardMode | "mixed";

const GOAL_OPTIONS = [5, 10, 20, 30];
const GOAL_KEY = "lexit:dailyGoal";
const MODE_KEY = "lexit:studyMode";

const MODES: { mode: StudyMode; label: string; hint: string }[] = [
  {
    mode: "classic",
    label: "Classic",
    hint: "See the word, recall the meaning",
  },
  { mode: "reverse", label: "Reverse", hint: "See the meaning, type the word" },
  { mode: "cloze", label: "Fill in", hint: "Complete an example sentence" },
  { mode: "mixed", label: "Mixed", hint: "A bit of everything" },
];
const CARD_MODES: CardMode[] = ["classic", "reverse", "cloze"];

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** A setting persisted in localStorage (read after mount to avoid SSR mismatch). */
function useStoredSetting<T extends string | number>(
  key: string,
  initial: T,
  allowed: readonly T[],
) {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const raw = localStorage.getItem(key);
    const parsed = (typeof initial === "number" ? Number(raw) : raw) as T;
    if (allowed.includes(parsed)) setValue(parsed);
  }, [key, initial, allowed]);
  const update = (next: T) => {
    setValue(next);
    localStorage.setItem(key, String(next));
  };
  return [value, update] as const;
}

const ALL_MODES = MODES.map((m) => m.mode);

export default function Flashcard() {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const userId = user?.id;
  const [scope, setScope] = useState<Scope>("vault");
  // Word ids picked in the vault ("Review these"), in review order.
  const [customOrder, setCustomOrder] = useState<string[] | null>(null);
  // Custom selections can include words outside the vault (e.g. from stats).
  const effectiveScope: Scope = !userId ? "all" : customOrder ? "all" : scope;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deck") !== "custom")
      return;
    try {
      const ids: unknown = JSON.parse(
        sessionStorage.getItem(CUSTOM_DECK_KEY) ?? "[]",
      );
      if (Array.isArray(ids) && ids.length > 0) {
        setCustomOrder(ids.filter((id) => typeof id === "string"));
      }
    } catch {
      // Ignore a malformed selection and fall back to daily reviews.
    }
  }, []);

  const deck = useQuery(
    api.study.getStudyDeck,
    isLoaded ? { userId, scope: effectiveScope } : "skip",
  ) as DeckWord[] | undefined;

  const today = localDay();
  const stats = useQuery(
    api.study.getStudyStats,
    userId ? { userId, today } : "skip",
  );
  const reviewWord = useMutation(api.study.reviewWord);
  const [goal, setGoal] = useStoredSetting(GOAL_KEY, 10, GOAL_OPTIONS);
  const [studyMode, setStudyMode] = useStoredSetting<StudyMode>(
    MODE_KEY,
    "classic",
    ALL_MODES,
  );
  const now = useNow();

  const [currentId, setCurrentId] = useState<Id<"words"> | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  // Bumped on every pick so the card resets even if the same word repeats.
  const [cardNonce, setCardNonce] = useState(0);

  const isSrs = !!userId;

  const isCustom = isSrs && customOrder !== null;

  const { queue, comingSoon } = useMemo(() => {
    if (!deck) return { queue: [] as DeckWord[], comingSoon: 0 };
    if (!isSrs) return { queue: deck, comingSoon: 0 };
    if (customOrder) {
      const byId = new Map(deck.map((w) => [w._id as string, w]));
      const picked = customOrder
        .map((id) => byId.get(id))
        .filter((w): w is DeckWord => !!w);
      return { queue: picked, comingSoon: 0 };
    }
    const built = buildQueue(deck, now);
    return {
      queue: built.queue.filter((w) => !pending.has(w._id)),
      comingSoon: built.comingSoon,
    };
  }, [deck, now, isSrs, pending, customOrder]);

  const dueCount = useMemo(
    () =>
      deck ? deck.filter((w) => w.review && w.review.dueAt <= now).length : 0,
    [deck, now],
  );

  const pickNext = useCallback(
    (exclude?: string) => {
      const candidates = queue.filter((w) => w._id !== exclude);
      if (candidates.length === 0) {
        setCurrentId(null);
        return;
      }
      // SRS: follow the queue order. Practice: random word.
      const next = isSrs
        ? candidates[0]
        : candidates[Math.floor(Math.random() * candidates.length)];
      setCurrentId(next._id);
      setCardNonce((n) => n + 1);
    },
    [queue, isSrs],
  );

  const wordData = queue.find((w) => w._id === currentId) ?? null;

  // Pick a card whenever there's none (initial load, deck switch, queue refill).
  useEffect(() => {
    if (!wordData && queue.length > 0) pickNext();
  }, [wordData, queue.length, pickNext]);

  const switchScope = (next: Scope) => {
    if (next === scope && !customOrder) return;
    setScope(next);
    setCustomOrder(null);
    setCurrentId(null);
  };

  const exitCustom = () => {
    setCustomOrder(null);
    setCurrentId(null);
    sessionStorage.removeItem(CUSTOM_DECK_KEY);
    router.replace("/flashcard");
  };

  const rate = useCallback(
    async (rating: Rating) => {
      if (!wordData || !userId) return;
      const id = wordData._id;
      if (customOrder) {
        // Forgotten words go to the back of the selection for another try.
        setCustomOrder((order) => {
          const rest = (order ?? []).filter((x) => x !== id);
          return rating === "forgot" ? [...rest, id] : rest;
        });
      } else {
        setPending((p) => new Set(p).add(id));
      }
      pickNext(id);
      try {
        await reviewWord({ userId, wordId: id, rating, day: localDay() });
      } catch (err) {
        toast.error((err as Error).message || "Couldn't save your review");
      } finally {
        setPending((p) => {
          const n = new Set(p);
          n.delete(id);
          return n;
        });
      }
    },
    [wordData, userId, reviewWord, pickNext, customOrder],
  );

  const onNext = useCallback(() => {
    if (wordData) pickNext(wordData._id);
  }, [wordData, pickNext]);

  // Each card gets a stable mode; "mixed" varies it per word and per review.
  const cardMode: CardMode =
    studyMode !== "mixed"
      ? studyMode
      : CARD_MODES[
          hashString(`${wordData?._id}:${wordData?.review?.reps ?? 0}`) %
            CARD_MODES.length
        ];

  const todayCount = stats?.todayCount ?? 0;
  const goalPct = Math.min(100, Math.round((todayCount / goal) * 100));
  const cycleGoal = () =>
    setGoal(
      GOAL_OPTIONS[(GOAL_OPTIONS.indexOf(goal) + 1) % GOAL_OPTIONS.length],
    );

  const segment = (active: boolean) =>
    `px-2.5 py-1.5 md:py-1 rounded-md text-sm font-sans text-center whitespace-nowrap cursor-pointer transition-colors ${
      active
        ? "bg-white text-zinc-950 shadow-sm dark:bg-zinc-700 dark:text-white"
        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
    }`;
  const segmentGroup = "flex rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5";

  const message = (children: React.ReactNode) => (
    <div
      className={`${panel} h-full flex flex-col items-center justify-center gap-3 text-center p-6`}
    >
      {children}
    </div>
  );

  return (
    <PageShell>
      <div className="h-full flex flex-col gap-4 md:gap-3">
        {/* Toolbar: deck, mode and progress */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-x-2 gap-y-3 pt-1 md:pt-0">
          {isCustom ? (
              <div className="flex items-center gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-900 px-3 py-1 text-sm font-sans">
                Vault selection · {queue.length} left
                <button
                  type="button"
                  onClick={exitCustom}
                  className="underline cursor-pointer text-zinc-500"
                >
                  Exit
                </button>
              </div>
            ) : (
              userId && (
                <div className={segmentGroup}>
                  {(["vault", "all"] as Scope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => switchScope(s)}
                      className={segment(scope === s)}
                    >
                      {s === "vault" ? (
                        <>
                          <span className="sm:hidden">Vault</span>
                          <span className="hidden sm:inline">My vault</span>
                        </>
                      ) : (
                        <>
                          All<span className="hidden sm:inline"> words</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              )
            )}
          <div
            className="order-last md:order-none w-full md:w-auto md:mr-auto grid grid-cols-4 md:flex rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5"
          >
            {MODES.map(({ mode, label, hint }) => (
              <button
                key={mode}
                type="button"
                title={hint}
                onClick={() => setStudyMode(mode)}
                className={segment(studyMode === mode)}
              >
                {label}
              </button>
            ))}
          </div>

          {userId ? (
            <div className="flex items-center gap-3.5 md:gap-4 text-sm font-sans text-zinc-500">
              <button
                type="button"
                onClick={cycleGoal}
                title="Daily goal — click to change"
                className="flex items-center gap-2 cursor-pointer"
              >
                <span className="w-10 md:w-16 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <span
                    className="block h-full bg-zinc-900 dark:bg-white transition-all"
                    style={{ width: `${goalPct}%` }}
                  />
                </span>
                {todayCount}/{goal}
              </button>
              <span
                className="flex items-center gap-1"
                title="Days in a row with at least one review"
              >
                <Flame
                  size={14}
                  className={(stats?.streak ?? 0) > 0 ? "text-orange-500" : ""}
                />
                {stats?.streak ?? 0}
              </span>
              <span className="whitespace-nowrap">{dueCount} due</span>
            </div>
          ) : (
            <p className="text-sm font-sans text-zinc-500">
              <span className="hidden sm:inline">Practicing random words · </span>
              <SignInButton>
                <button type="button" className="underline cursor-pointer">
                  sign in
                </button>
              </SignInButton>{" "}
              to track progress
            </p>
          )}
        </div>

        <div className="flex-1 min-h-0">
          {!deck ? (
            message(<p className="text-zinc-500">Loading words...</p>)
          ) : deck.length === 0 ? (
            message(
              <>
                <p className="text-2xl">
                  {effectiveScope === "vault"
                    ? "Your vault is empty"
                    : "No words yet"}
                </p>
                <div className="flex gap-2">
                  <Link href="/add-word">
                    <Button variant="outline">Add a word</Button>
                  </Link>
                  {effectiveScope === "vault" && (
                    <Button onClick={() => switchScope("all")}>
                      Study all words
                    </Button>
                  )}
                </div>
              </>,
            )
          ) : !wordData ? (
            queue.length > 0 ? (
              message(<p className="text-zinc-500">Loading...</p>)
            ) : isCustom ? (
              message(
                <>
                  <p className="text-3xl">Selection reviewed 🎉</p>
                  <div className="flex gap-2">
                    <Link href="/vault">
                      <Button variant="outline">Back to vault</Button>
                    </Link>
                    <Button onClick={exitCustom}>Continue daily reviews</Button>
                  </div>
                </>,
              )
            ) : (
              message(
                <>
                  <p className="text-3xl">You're done for today 🎉</p>
                  <p className="text-zinc-500">
                    {comingSoon > 0
                      ? `${comingSoon} word${comingSoon > 1 ? "s" : ""} will come back for another try within the hour.`
                      : "Come back tomorrow for your next reviews."}
                  </p>
                  {effectiveScope === "vault" && (
                    <Button
                      variant="outline"
                      onClick={() => switchScope("all")}
                    >
                      Keep going with all words
                    </Button>
                  )}
                </>,
              )
            )
          ) : (
            <StudyCard
              key={`${cardNonce}:${wordData._id}:${cardMode}`}
              word={wordData}
              mode={cardMode}
              isSrs={isSrs}
              now={now}
              queueLeft={queue.length}
              onRate={rate}
              onNext={onNext}
            />
          )}
        </div>
      </div>
    </PageShell>
  );
}
