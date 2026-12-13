"use client";

import { cx } from "class-variance-authority";
import { Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Highlighted from "@/components/Highlighted";
import { panel } from "@/components/PageShell";
import {
  checkAnswer,
  diffMarks,
  hashString,
  makeCloze,
  suggestedRating,
  type Verdict,
} from "@/lib/answer";
import { speak } from "@/lib/speech";
import type { DeckWord } from "@/lib/study";
import { formatDue, type Rating, schedule } from "../../../convex/srs";

export type CardMode = "classic" | "reverse" | "cloze";

const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "forgot", label: "Forgot", key: "1" },
  { rating: "hard", label: "Hard", key: "2" },
  { rating: "good", label: "Got it", key: "3" },
];

const RATING_TONES: Record<Rating, { idle: string; active: string }> = {
  forgot: {
    idle: "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20",
    active:
      "bg-red-600 text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600",
  },
  hard: {
    idle: "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20",
    active:
      "bg-amber-500 text-white hover:bg-amber-600 dark:bg-amber-500 dark:text-black",
  },
  good: {
    idle: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20",
    active:
      "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black",
  },
};

const PROMPTS: Record<CardMode, string> = {
  classic: "Do you remember what this means?",
  reverse: "Which word means this?",
  cloze: "Fill in the blank",
};

const VERDICT_STYLES: Record<Verdict, string> = {
  correct: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300",
  close: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  wrong: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
};

const emptyReveal = { meaning: false, trigger: false, examples: false };

const kbd =
  "font-sans text-[11px] px-1.5 py-0.5 rounded border border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
const label =
  "text-[11px] font-sans font-medium uppercase tracking-wider text-zinc-400 mb-2";

function Section({
  title,
  shown,
  locked,
  onReveal,
  children,
}: {
  title: string;
  shown: boolean;
  /** Can't be revealed by clicking (typed modes before answering). */
  locked?: boolean;
  onReveal: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onReveal}
      disabled={shown || locked}
      className="block w-full text-left cursor-pointer disabled:cursor-default"
    >
      <p className={label}>
        {title}
        {!shown && !locked && (
          <span className="ml-2 normal-case tracking-normal text-zinc-400/80">
            · <span className="md:hidden">tap</span>
            <span className="hidden md:inline">click</span> to reveal
          </span>
        )}
      </p>
      <div
        className={cx(
          "transition-all duration-300",
          !shown && "blur-[7px] select-none opacity-50",
        )}
      >
        {children}
      </div>
    </button>
  );
}

interface StudyCardProps {
  word: DeckWord;
  mode: CardMode;
  isSrs: boolean;
  now: number;
  queueLeft: number;
  onRate: (rating: Rating) => void;
  onNext: () => void;
}

export default function StudyCard({
  word,
  mode,
  isSrs,
  now,
  queueLeft,
  onRate,
  onNext,
}: StudyCardProps) {
  const cloze = useMemo(
    () =>
      mode === "cloze"
        ? makeCloze(word.word, word.examples ?? [], hashString(word._id))
        : null,
    [mode, word],
  );
  // Cloze needs an example containing the word; otherwise ask in reverse.
  const effectiveMode: CardMode = mode === "cloze" && !cloze ? "reverse" : mode;
  const typed = effectiveMode !== "classic";

  const [revealed, setRevealed] = useState(emptyReveal);
  const [answer, setAnswer] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Autofocus only with a mouse/trackpad: on phones it would pop the keyboard
  // over the card before the learner has read the prompt.
  useEffect(() => {
    if (typed && window.matchMedia("(pointer: fine)").matches)
      inputRef.current?.focus();
  }, [typed]);

  const hasExamples = !!word.examples?.length;
  const answered = typed ? verdict !== null : revealed.meaning;
  const suggestion = verdict ? suggestedRating[verdict] : null;
  const locked = typed && verdict === null;
  const typedAnswer = answer.trim();

  const revealAll = () =>
    setRevealed({ meaning: true, trigger: true, examples: true });

  const revealNext = () => {
    if (!revealed.meaning) setRevealed((p) => ({ ...p, meaning: true }));
    else if (!revealed.trigger) setRevealed((p) => ({ ...p, trigger: true }));
    else if (!revealed.examples && hasExamples)
      setRevealed((p) => ({ ...p, examples: true }));
    else if (!isSrs) onNext();
  };

  const submitAnswer = (e?: React.FormEvent) => {
    e?.preventDefault();
    const accepted = cloze ? [cloze.answer, word.word] : [word.word];
    setVerdict(checkAnswer(answer, accepted));
    revealAll();
    inputRef.current?.blur();
  };

  // Re-subscribed every render so the handler always sees current state.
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

      if (isSrs && answered) {
        const match = RATINGS.find((r) => r.key === event.key);
        if (match) {
          event.preventDefault();
          onRate(match.rating);
          return;
        }
      }

      if (event.code !== "Space" && event.code !== "Enter") return;
      event.preventDefault();

      if (typed) {
        if (verdict === null) inputRef.current?.focus();
        else if (isSrs && suggestion) onRate(suggestion);
        else if (!isSrs) onNext();
        return;
      }
      revealNext();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  // Only mark letters when the learner actually typed something.
  const marks =
    verdict && verdict !== "correct" && typedAnswer
      ? diffMarks(typedAnswer, word.word)
      : null;

  const showWord = effectiveMode === "classic" || verdict !== null;

  const wordHeading = (
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-center justify-center gap-1">
        <h2 className="text-5xl sm:text-6xl tracking-tight break-words min-w-0">
          {marks
            ? [...word.word].map((ch, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: letters of a word
                  key={i}
                  className={
                    marks[i]
                      ? ""
                      : "text-red-500 underline decoration-2 underline-offset-4"
                  }
                >
                  {ch}
                </span>
              ))
            : word.word}
        </h2>
        <button
          type="button"
          aria-label={`Pronounce ${word.word}`}
          title="Pronounce"
          onClick={() =>
            speak(word.word, {
              onStart: () => setSpeaking(true),
              onEnd: () => setSpeaking(false),
            })
          }
          className={cx(
            "p-2.5 rounded-full hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer transition-colors",
            speaking ? "text-zinc-900 dark:text-white" : "text-zinc-400",
          )}
        >
          <Volume2 size={20} />
        </button>
      </div>
      {!!word.partOfSpeech?.length && (
        <span className="italic text-zinc-500">
          {word.partOfSpeech.join(", ")}
        </span>
      )}
    </div>
  );

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden md:grid md:grid-cols-2 md:auto-rows-[minmax(0,1fr)] md:gap-4">
      {/* Front: the question. On phones both halves share the screen and
          scroll inside themselves, so the page never scrolls. */}
      <section
        className={`${panel} flex-[4_1_0%] min-h-0 relative flex flex-col overflow-y-auto no-scrollbar px-5 pt-11 pb-5 md:p-8 text-center md:min-h-[340px]`}
      >
        <div className="absolute top-4 inset-x-5 flex justify-between gap-3 text-xs font-sans text-zinc-400">
          <span>{PROMPTS[effectiveMode]}</span>
          {isSrs && (
            <span>
              {word.review ? "review" : "new"} · {queueLeft} left
            </span>
          )}
        </div>

        <div className="m-auto w-full flex flex-col items-center gap-6 md:gap-8">
          {effectiveMode === "reverse" && (
            <p className="text-2xl sm:text-3xl leading-snug max-w-md">
              {word.meaning}
            </p>
          )}
          {effectiveMode === "cloze" && cloze && (
            <p className="text-2xl sm:text-3xl leading-snug max-w-md">
              {cloze.before}
              <span className="inline-block min-w-20 border-b-2 border-zinc-400 px-1">
                {verdict ? cloze.answer : " "}
              </span>
              {cloze.after}
            </p>
          )}

          {showWord && wordHeading}

          {typed &&
            (verdict === null ? (
              <div className="w-full max-w-sm flex flex-col items-center gap-3">
                <form onSubmit={submitAnswer} className="flex w-full gap-2">
                  <input
                    ref={inputRef}
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Type the word"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="done"
                    className="flex-1 min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2.5 md:py-2 text-xl outline-none focus:border-zinc-900 dark:focus:border-white"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black px-5 md:px-4 cursor-pointer"
                  >
                    Check
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => submitAnswer()}
                  className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  I don't know — show me
                </button>
              </div>
            ) : (
              <span
                className={cx(
                  "rounded-full px-3 py-1 text-sm font-sans",
                  typedAnswer
                    ? VERDICT_STYLES[verdict]
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
                )}
              >
                {!typedAnswer
                  ? "Here's the answer"
                  : verdict === "correct"
                    ? "Correct!"
                    : verdict === "close"
                      ? `Almost — you typed "${typedAnswer}"`
                      : `Not quite — you typed "${typedAnswer}"`}
              </span>
            ))}
        </div>
      </section>

      {/* Back: the answer + rating */}
      <section
        className={`${panel} flex-[5_1_0%] min-h-0 flex flex-col overflow-hidden md:min-h-[340px]`}
      >
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 py-5 sm:p-8 flex flex-col gap-6 md:gap-7">
          {locked && (
            <p className="text-sm font-sans text-zinc-400">
              Answer first — the details unlock after you check.
            </p>
          )}
          {effectiveMode !== "reverse" && (
            <Section
              title="Meaning"
              shown={revealed.meaning}
              locked={locked}
              onReveal={() => setRevealed((p) => ({ ...p, meaning: true }))}
            >
              <p className="text-2xl leading-snug">{word.meaning}</p>
            </Section>
          )}
          <Section
            title="Memory trigger"
            shown={revealed.trigger}
            locked={locked}
            onReveal={() => setRevealed((p) => ({ ...p, trigger: true }))}
          >
            <p className="text-lg italic text-zinc-700 dark:text-zinc-300">
              {word.trigger}
            </p>
          </Section>
          {hasExamples && (
            <Section
              title="In a sentence"
              shown={revealed.examples}
              locked={locked}
              onReveal={() => setRevealed((p) => ({ ...p, examples: true }))}
            >
              <ul className="flex flex-col gap-3">
                {word.examples.map((ex) => (
                  <li
                    key={ex}
                    className="text-lg leading-relaxed text-zinc-600 dark:text-zinc-400 border-l-2 border-zinc-200 dark:border-zinc-800 pl-4"
                  >
                    <Highlighted text={ex} word={word.word} />
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <footer className="shrink-0 border-t border-zinc-200 dark:border-zinc-800 p-3">
          {isSrs && answered ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                {RATINGS.map(({ rating, label: text, key }) => {
                  const highlighted = (suggestion ?? "good") === rating;
                  const tone = RATING_TONES[rating];
                  return (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => onRate(rating)}
                      className={cx(
                        "h-14 md:h-auto md:py-2.5 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition active:scale-[0.97]",
                        highlighted ? tone.active : tone.idle,
                      )}
                    >
                      <span className="text-lg leading-none">
                        {text}
                        <span className="hidden md:inline ml-1 text-xs font-sans opacity-50">
                          {key}
                        </span>
                      </span>
                      <span className="text-[11px] font-sans opacity-70">
                        {formatDue(schedule(word.review, rating, now), now)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="hidden md:block mt-2 text-center text-xs font-sans text-zinc-400">
                How well did you remember it?
                {suggestion && (
                  <span className="hidden md:inline">
                    {" "}
                    <kbd className={kbd}>Enter</kbd> picks the highlighted one
                  </span>
                )}
              </p>
            </>
          ) : isSrs ? (
            <div className="flex items-center justify-between gap-3 md:px-1">
              <p
                className={cx(
                  "text-sm font-sans text-zinc-500",
                  !typed && "hidden md:block",
                )}
              >
                {typed ? (
                  <>
                    Type your answer, then{" "}
                    <span className="md:hidden">Check</span>
                    <kbd className={cx(kbd, "hidden md:inline")}>Enter</kbd>
                  </>
                ) : (
                  <>
                    Recall it, then <kbd className={kbd}>Space</kbd> to reveal
                  </>
                )}
              </p>
              {!typed && (
                <button
                  type="button"
                  onClick={revealNext}
                  className="w-full md:w-auto rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black px-4 py-3 md:py-2 cursor-pointer"
                >
                  Reveal
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 md:px-1">
              <p className="hidden md:block text-sm font-sans text-zinc-500">
                <kbd className={kbd}>Space</kbd> reveals, then moves on
              </p>
              <div className="flex flex-1 md:flex-none gap-2 [&>button]:flex-1 md:[&>button]:flex-none [&>button]:py-3 md:[&>button]:py-2">
                {!typed && !revealed.meaning && (
                  <button
                    type="button"
                    onClick={revealAll}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-4 py-2 cursor-pointer"
                  >
                    Reveal
                  </button>
                )}
                <button
                  type="button"
                  onClick={onNext}
                  className="rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black px-4 py-2 cursor-pointer"
                >
                  Next word
                </button>
              </div>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}
