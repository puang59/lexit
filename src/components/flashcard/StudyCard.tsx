"use client";

import { Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  checkAnswer,
  diffMarks,
  hashString,
  makeCloze,
  suggestedRating,
  type Verdict,
} from "@/lib/answer";
import { speak } from "@/lib/speech";
import { type DeckWord, escapeRegExp } from "@/lib/study";
import { formatDue, type Rating, schedule } from "../../../convex/srs";

export type CardMode = "classic" | "reverse" | "cloze";

const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "forgot", label: "Forgot", key: "1" },
  { rating: "hard", label: "Hard", key: "2" },
  { rating: "good", label: "Got it", key: "3" },
];

const emptyReveal = { meaning: false, trigger: false, examples: false };

const kbd =
  "bg-gray-100 text-gray-600 text-xs px-1.5 py-0.5 rounded border dark:bg-zinc-700 dark:text-gray-300";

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

function Blurred({
  show,
  children,
}: {
  show: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`transition-all duration-300 ease-in-out ${!show ? "blur-[6px] select-none opacity-40" : "blur-0 opacity-100"}`}
    >
      {children}
    </div>
  );
}

const sectionLabel =
  "font-semibold text-zinc-500 text-sm block uppercase tracking-wide mb-1";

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
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typed) inputRef.current?.focus();
  }, [typed]);

  const hasExamples = !!word.examples?.length;
  const answered = typed ? verdict !== null : revealed.meaning;
  const suggestion = verdict ? suggestedRating[verdict] : null;
  const showAll = typed && verdict !== null;

  const submitAnswer = (e?: React.FormEvent) => {
    e?.preventDefault();
    const accepted = cloze ? [cloze.answer, word.word] : [word.word];
    setVerdict(checkAnswer(answer, accepted));
    setRevealed({ meaning: true, trigger: true, examples: true });
    inputRef.current?.blur();
  };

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

      if (!revealed.meaning) setRevealed((p) => ({ ...p, meaning: true }));
      else if (!revealed.trigger) setRevealed((p) => ({ ...p, trigger: true }));
      else if (!revealed.examples && hasExamples)
        setRevealed((p) => ({ ...p, examples: true }));
      else if (!isSrs) onNext();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isSrs,
    answered,
    typed,
    verdict,
    suggestion,
    revealed,
    hasExamples,
    onRate,
    onNext,
  ]);

  const marks =
    verdict && verdict !== "correct" ? diffMarks(answer, word.word) : null;

  const prompt =
    effectiveMode === "reverse"
      ? "Which word means this?"
      : effectiveMode === "cloze"
        ? "Fill in the blank"
        : null;

  return (
    <>
      <div className="flex flex-col w-full bg-transparent border-2 border-dotted border-zinc-300 dark:border-zinc-700 rounded-lg p-5 sm:p-8 text-center gap-5 relative">
        {isSrs && (
          <span className="absolute top-2 right-3 text-xs text-zinc-400">
            {word.review ? "review" : "new"} · {queueLeft} left
          </span>
        )}

        {prompt && (
          <span className="text-xs uppercase tracking-wide text-zinc-400 -mb-3">
            {prompt}
          </span>
        )}

        {/* Front of the card */}
        {effectiveMode === "reverse" && (
          <p className="text-xl sm:text-2xl text-zinc-800 dark:text-zinc-200">
            {word.meaning}
          </p>
        )}
        {effectiveMode === "cloze" && cloze && (
          <p className="text-lg sm:text-xl text-zinc-800 dark:text-zinc-200">
            {cloze.before}
            <span className="inline-block min-w-16 border-b-2 border-zinc-400 font-semibold">
              {verdict ? cloze.answer : " "}
            </span>
            {cloze.after}
          </p>
        )}

        {(effectiveMode === "classic" || showAll) && (
          <div className="flex items-center justify-center gap-2">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight break-words">
              {marks
                ? [...word.word].map((ch, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: letters of a word
                      key={i}
                      className={
                        marks[i] ? "" : "text-red-500 underline decoration-2"
                      }
                    >
                      {ch}
                    </span>
                  ))
                : word.word}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-label={`Pronounce ${word.word}`}
              onClick={() => speak(word.word)}
            >
              <Volume2 size={16} />
            </Button>
            {!!word.partOfSpeech?.length && (
              <span className="text-sm italic text-zinc-500">
                {word.partOfSpeech.join(", ")}
              </span>
            )}
          </div>
        )}

        {/* Typed answer */}
        {typed &&
          (verdict === null ? (
            <form onSubmit={submitAnswer} className="flex gap-2">
              <input
                ref={inputRef}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type the word"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 bg-transparent rounded-sm px-3 py-2 text-lg outline-none focus:border-black dark:focus:border-white"
              />
              <Button type="submit" className="h-auto cursor-pointer">
                Check
              </Button>
            </form>
          ) : (
            <p
              className={`text-sm font-medium ${
                verdict === "correct"
                  ? "text-green-600"
                  : verdict === "close"
                    ? "text-amber-600"
                    : "text-red-500"
              }`}
            >
              {verdict === "correct"
                ? "Correct!"
                : verdict === "close"
                  ? `Almost — you typed "${answer.trim()}"`
                  : answer.trim()
                    ? `Not quite — you typed "${answer.trim()}"`
                    : "Here's the answer"}
            </p>
          ))}

        {/* Back of the card */}
        <div className="flex flex-col gap-5 text-base sm:text-lg relative z-10 w-full mt-2 text-left">
          {effectiveMode !== "reverse" && (
            <button
              type="button"
              className="relative cursor-pointer text-left"
              onClick={() => setRevealed((p) => ({ ...p, meaning: true }))}
            >
              <span className={sectionLabel}>Meaning</span>
              <Blurred show={revealed.meaning}>
                <p className="text-zinc-800 dark:text-zinc-200">
                  {word.meaning}
                </p>
              </Blurred>
            </button>
          )}

          {(!typed || showAll) && (
            <button
              type="button"
              className="relative cursor-pointer text-left border-t border-zinc-200 dark:border-zinc-800 pt-4"
              onClick={() => setRevealed((p) => ({ ...p, trigger: true }))}
            >
              <span className={sectionLabel}>Trigger</span>
              <Blurred show={revealed.trigger}>
                <p className="text-zinc-800 dark:text-zinc-300 italic">
                  {word.trigger}
                </p>
              </Blurred>
            </button>
          )}

          {hasExamples && (!typed || showAll) && (
            <button
              type="button"
              className="relative cursor-pointer text-left border-t border-zinc-200 dark:border-zinc-800 pt-4"
              onClick={() => setRevealed((p) => ({ ...p, examples: true }))}
            >
              <span className={`${sectionLabel} mb-2`}>Examples</span>
              <Blurred show={revealed.examples}>
                <ul className="text-left flex flex-col gap-1 list-disc list-inside">
                  {word.examples.map((ex) => (
                    <li key={ex} className="text-zinc-800 dark:text-zinc-300">
                      <Highlighted text={ex} word={word.word} />
                    </li>
                  ))}
                </ul>
              </Blurred>
            </button>
          )}
        </div>

        {typed && verdict === null && (
          <button
            type="button"
            onClick={() => submitAnswer()}
            className="text-sm text-zinc-500 underline cursor-pointer self-center"
          >
            I don't know — show me
          </button>
        )}
      </div>

      <div className="mt-8 flex gap-3 min-h-14 items-center">
        {isSrs ? (
          answered ? (
            RATINGS.map(({ rating, label, key }) => (
              <Button
                key={rating}
                variant={
                  (suggestion ?? "good") === rating ? "default" : "outline"
                }
                className="px-5 py-6 text-base font-medium rounded-sm border-zinc-300 dark:border-zinc-800 flex flex-col gap-0 h-auto cursor-pointer"
                onClick={() => onRate(rating)}
              >
                <span>
                  {label} <span className="opacity-60">[{key}]</span>
                </span>
                <span className="text-xs opacity-60">
                  {formatDue(schedule(word.review, rating, now), now)}
                </span>
              </Button>
            ))
          ) : (
            <p className="text-sm text-zinc-500">
              {typed ? (
                <>
                  Type your answer and press <kbd className={kbd}>Enter</kbd>
                </>
              ) : (
                <>
                  Try to recall it, then press <kbd className={kbd}>Space</kbd>{" "}
                  to reveal
                </>
              )}
            </p>
          )
        ) : (
          <Button
            variant="outline"
            className="px-8 py-6 text-lg font-medium transition-all rounded-sm border-zinc-300 dark:border-zinc-800"
            onClick={onNext}
          >
            Next Word
          </Button>
        )}
      </div>
      {isSrs && answered && (
        <p className="mt-3 text-xs text-zinc-400">
          How well did you remember it?
          {suggestion && (
            <>
              {" "}
              <kbd className={kbd}>Enter</kbd> accepts the highlighted choice
            </>
          )}
        </p>
      )}
    </>
  );
}
