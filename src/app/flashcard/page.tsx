"use client";

import {
  SignedIn,
  SignedOut,
  SignInButton,
  SignUpButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { Flame } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import HelpDialog from "@/components/HelpDialog";
import NavBar from "@/components/NavBar";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
import { Button } from "@/components/ui/button";
import { buildQueue, type DeckWord, escapeRegExp, localDay } from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { formatDue, type Rating, schedule } from "../../../convex/srs";

type Scope = "vault" | "all";

const GOAL_OPTIONS = [5, 10, 20, 30];
const GOAL_KEY = "lexit:dailyGoal";

const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "forgot", label: "Forgot", key: "1" },
  { rating: "hard", label: "Hard", key: "2" },
  { rating: "good", label: "Got it", key: "3" },
];

const emptyReveal = { meaning: false, trigger: false, examples: false };

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function useDailyGoal() {
  const [goal, setGoal] = useState(10);
  useEffect(() => {
    const saved = Number(localStorage.getItem(GOAL_KEY));
    if (GOAL_OPTIONS.includes(saved)) setGoal(saved);
  }, []);
  const cycleGoal = () => {
    const next =
      GOAL_OPTIONS[(GOAL_OPTIONS.indexOf(goal) + 1) % GOAL_OPTIONS.length];
    setGoal(next);
    localStorage.setItem(GOAL_KEY, String(next));
  };
  return { goal, cycleGoal };
}

function Highlighted({ text, word }: { text: string; word: string }) {
  const regex = new RegExp(`(\\b${escapeRegExp(word)}\\w*)`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
          <strong key={i} className="font-semibold">
            {part}
          </strong>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export default function Flashcard() {
  const { user, isLoaded } = useUser();
  const userId = user?.id;
  const [scope, setScope] = useState<Scope>("vault");
  const effectiveScope: Scope = userId ? scope : "all";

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
  const { goal, cycleGoal } = useDailyGoal();
  const now = useNow();

  const [currentId, setCurrentId] = useState<Id<"words"> | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [revealed, setRevealed] = useState(emptyReveal);

  const isSrs = !!userId;

  const { queue, comingSoon } = useMemo(() => {
    if (!deck) return { queue: [] as DeckWord[], comingSoon: 0 };
    if (!isSrs) return { queue: deck, comingSoon: 0 };
    const built = buildQueue(deck, now);
    return {
      queue: built.queue.filter((w) => !pending.has(w._id)),
      comingSoon: built.comingSoon,
    };
  }, [deck, now, isSrs, pending]);

  const dueCount = useMemo(
    () =>
      deck ? deck.filter((w) => w.review && w.review.dueAt <= now).length : 0,
    [deck, now],
  );

  const pickNext = useCallback(
    (exclude?: string) => {
      setRevealed(emptyReveal);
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
    },
    [queue, isSrs],
  );

  const wordData = queue.find((w) => w._id === currentId) ?? null;

  // Pick a card whenever there's none (initial load, deck switch, queue refill).
  useEffect(() => {
    if (!wordData && queue.length > 0) pickNext();
  }, [wordData, queue.length, pickNext]);

  const switchScope = (next: Scope) => {
    if (next === scope) return;
    setScope(next);
    setCurrentId(null);
    setRevealed(emptyReveal);
  };

  const rate = useCallback(
    async (rating: Rating) => {
      if (!wordData || !userId) return;
      const id = wordData._id;
      setPending((p) => new Set(p).add(id));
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
    [wordData, userId, reviewWord, pickNext],
  );

  const hasExamples = !!wordData?.examples?.length;
  const fullyRevealed =
    revealed.meaning && revealed.trigger && (revealed.examples || !hasExamples);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      if (!wordData) return;

      if (isSrs && revealed.meaning) {
        const match = RATINGS.find((r) => r.key === event.key);
        if (match) {
          event.preventDefault();
          rate(match.rating);
          return;
        }
      }

      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        if (!revealed.meaning) setRevealed((p) => ({ ...p, meaning: true }));
        else if (!revealed.trigger)
          setRevealed((p) => ({ ...p, trigger: true }));
        else if (!revealed.examples && hasExamples)
          setRevealed((p) => ({ ...p, examples: true }));
        else if (!isSrs) pickNext(wordData._id);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [wordData, revealed, isSrs, hasExamples, rate, pickNext]);

  const todayCount = stats?.todayCount ?? 0;
  const goalPct = Math.min(100, Math.round((todayCount / goal) * 100));

  return (
    <SmoothFadeLayout>
      <main className="flex flex-col items-center justify-center text-black h-screen overflow-hidden dark:text-gray-200">
        <header className="flex justify-end items-center p-2 sm:p-4 gap-2 sm:gap-4 h-16 w-full max-w-4xl mx-auto">
          <NavBar />
          <SignedOut>
            <SignInButton>
              <Button variant="outline">Sign In</Button>
            </SignInButton>
            <SignUpButton>
              <Button>Sign Up</Button>
            </SignUpButton>
          </SignedOut>
          <SignedIn>
            <UserButton />
          </SignedIn>
        </header>

        <div className="flex flex-col flex-1 items-center justify-center w-full max-w-lg mx-auto px-4 mt-4 sm:mt-0 pb-16 overflow-y-auto">
          {/* Deck + progress */}
          <div className="flex flex-col items-center gap-3 mb-6 w-full">
            {userId ? (
              <>
                <div className="flex rounded-sm border border-zinc-300 dark:border-zinc-700 p-0.5 text-sm">
                  {(["vault", "all"] as Scope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => switchScope(s)}
                      className={`px-3 py-1 rounded-sm cursor-pointer transition-colors ${
                        scope === s
                          ? "bg-black text-white dark:bg-white dark:text-black"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {s === "vault" ? "My vault" : "All words"}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-4 text-sm text-zinc-600 dark:text-zinc-400">
                  <button
                    type="button"
                    onClick={cycleGoal}
                    title="Click to change your daily goal"
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <span className="w-20 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <span
                        className="block h-full bg-black dark:bg-white transition-all"
                        style={{ width: `${goalPct}%` }}
                      />
                    </span>
                    {todayCount}/{goal} today
                  </button>
                  <span className="flex items-center gap-1">
                    <Flame
                      size={14}
                      className={
                        (stats?.streak ?? 0) > 0 ? "text-orange-500" : ""
                      }
                    />
                    {stats?.streak ?? 0}-day streak
                  </span>
                  <span>{dueCount} due</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-zinc-500 text-center">
                Practicing random words.{" "}
                <SignInButton>
                  <button type="button" className="underline cursor-pointer">
                    Sign in
                  </button>
                </SignInButton>{" "}
                to track progress and get spaced reviews.
              </p>
            )}
          </div>

          {!deck ? (
            <div className="text-lg">Loading words...</div>
          ) : deck.length === 0 ? (
            <div className="text-center flex flex-col items-center gap-3">
              <p className="text-lg text-gray-500">
                {effectiveScope === "vault"
                  ? "Your vault is empty."
                  : "No words yet."}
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
            </div>
          ) : !wordData ? (
            queue.length > 0 ? (
              <div className="text-lg">Loading...</div>
            ) : (
              <div className="text-center flex flex-col items-center gap-2">
                <p className="text-2xl font-semibold">
                  You're done for today 🎉
                </p>
                <p className="text-zinc-500">
                  {comingSoon > 0
                    ? `${comingSoon} word${comingSoon > 1 ? "s" : ""} will come back for another try within the hour.`
                    : "Come back tomorrow for your next reviews."}
                </p>
              </div>
            )
          ) : (
            <>
              <div className="flex flex-col w-full bg-transparent border-2 border-dotted border-zinc-300 dark:border-zinc-700 rounded-lg p-5 sm:p-8 text-center gap-5 relative">
                {isSrs && (
                  <span className="absolute top-2 right-3 text-xs text-zinc-400">
                    {wordData.review ? "review" : "new"} · {queue.length} left
                  </span>
                )}
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight break-words">
                  {wordData.word}
                </h2>

                <div className="flex flex-col gap-5 text-base sm:text-lg relative z-10 w-full mt-2 text-left">
                  <button
                    type="button"
                    className="relative cursor-pointer text-left"
                    onClick={() =>
                      setRevealed((p) => ({ ...p, meaning: true }))
                    }
                  >
                    <span className="font-semibold text-zinc-500 text-sm block uppercase tracking-wide mb-1">
                      Meaning
                    </span>
                    <div
                      className={`transition-all duration-300 ease-in-out ${!revealed.meaning ? "blur-[6px] select-none opacity-40" : "blur-0 opacity-100"}`}
                    >
                      <p className="text-zinc-800 dark:text-zinc-200">
                        {wordData.meaning}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="relative cursor-pointer text-left border-t border-zinc-200 dark:border-zinc-800 pt-4"
                    onClick={() =>
                      setRevealed((p) => ({ ...p, trigger: true }))
                    }
                  >
                    <span className="font-semibold text-zinc-500 text-sm block uppercase tracking-wide mb-1">
                      Trigger
                    </span>
                    <div
                      className={`transition-all duration-300 ease-in-out ${!revealed.trigger ? "blur-[6px] select-none opacity-40" : "blur-0 opacity-100"}`}
                    >
                      <p className="text-zinc-800 dark:text-zinc-300 italic">
                        {wordData.trigger}
                      </p>
                    </div>
                  </button>

                  {hasExamples && (
                    <button
                      type="button"
                      className="relative cursor-pointer text-left border-t border-zinc-200 dark:border-zinc-800 pt-4"
                      onClick={() =>
                        setRevealed((p) => ({ ...p, examples: true }))
                      }
                    >
                      <span className="font-semibold text-zinc-500 text-sm block uppercase tracking-wide mb-2">
                        Examples
                      </span>
                      <div
                        className={`transition-all duration-300 ease-in-out ${!revealed.examples ? "blur-[6px] select-none opacity-40" : "blur-0 opacity-100"}`}
                      >
                        <ul className="text-left flex flex-col gap-1 list-disc list-inside">
                          {wordData.examples.map((ex) => (
                            <li
                              key={ex}
                              className="text-zinc-800 dark:text-zinc-300"
                            >
                              <Highlighted text={ex} word={wordData.word} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-8 flex gap-3 min-h-14 items-center">
                {isSrs ? (
                  revealed.meaning ? (
                    RATINGS.map(({ rating, label, key }) => (
                      <Button
                        key={rating}
                        variant={rating === "good" ? "default" : "outline"}
                        className="px-5 py-6 text-base font-medium rounded-sm border-zinc-300 dark:border-zinc-800 flex flex-col gap-0 h-auto cursor-pointer"
                        onClick={() => rate(rating)}
                      >
                        <span>
                          {label} <span className="opacity-60">[{key}]</span>
                        </span>
                        <span className="text-xs opacity-60">
                          {formatDue(
                            schedule(wordData.review, rating, now),
                            now,
                          )}
                        </span>
                      </Button>
                    ))
                  ) : (
                    <p className="text-sm text-zinc-500">
                      Try to recall it, then press{" "}
                      <kbd className="bg-gray-100 text-gray-600 text-xs px-1.5 py-0.5 rounded border dark:bg-zinc-700 dark:text-gray-300">
                        Space
                      </kbd>{" "}
                      to reveal
                    </p>
                  )
                ) : (
                  <Button
                    variant="outline"
                    className="px-8 py-6 text-lg font-medium transition-all rounded-sm border-zinc-300 dark:border-zinc-800"
                    onClick={() => pickNext(wordData._id)}
                  >
                    Next Word
                  </Button>
                )}
              </div>
              {isSrs && fullyRevealed && (
                <p className="mt-3 text-xs text-zinc-400">
                  How well did you remember it?
                </p>
              )}
            </>
          )}
        </div>
        <HelpDialog />
        <Toaster position="top-right" />
      </main>
    </SmoothFadeLayout>
  );
}
