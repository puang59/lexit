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
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import StudyCard, { type CardMode } from "@/components/flashcard/StudyCard";
import HelpDialog from "@/components/HelpDialog";
import NavBar from "@/components/NavBar";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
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
  const effectiveScope: Scope = !userId ? "all" : customOrder ? "vault" : scope;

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

  const pill = (active: boolean) =>
    `px-3 py-1 rounded-sm cursor-pointer transition-colors ${
      active
        ? "bg-black text-white dark:bg-white dark:text-black"
        : "text-zinc-600 dark:text-zinc-400"
    }`;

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
          {/* Deck, mode and progress */}
          <div className="flex flex-col items-center gap-3 mb-6 w-full">
            {isCustom && (
              <div className="flex items-center gap-3 text-sm border border-zinc-300 dark:border-zinc-700 rounded-sm px-3 py-1.5">
                <span>
                  Reviewing your vault selection · {queue.length} left
                </span>
                <button
                  type="button"
                  onClick={exitCustom}
                  className="underline cursor-pointer text-zinc-500"
                >
                  Exit
                </button>
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2 text-sm">
              {userId && (
                <div className="flex rounded-sm border border-zinc-300 dark:border-zinc-700 p-0.5">
                  {(["vault", "all"] as Scope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => switchScope(s)}
                      className={pill(scope === s && !isCustom)}
                    >
                      {s === "vault" ? "My vault" : "All words"}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex rounded-sm border border-zinc-300 dark:border-zinc-700 p-0.5">
                {MODES.map(({ mode, label, hint }) => (
                  <button
                    key={mode}
                    type="button"
                    title={hint}
                    onClick={() => setStudyMode(mode)}
                    className={pill(studyMode === mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {userId ? (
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
            ) : isCustom ? (
              <div className="text-center flex flex-col items-center gap-3">
                <p className="text-2xl font-semibold">Selection reviewed 🎉</p>
                <div className="flex gap-2">
                  <Link href="/vault">
                    <Button variant="outline">Back to vault</Button>
                  </Link>
                  <Button onClick={exitCustom}>Continue daily reviews</Button>
                </div>
              </div>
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
        <HelpDialog />
        <Toaster position="top-right" />
      </main>
    </SmoothFadeLayout>
  );
}
