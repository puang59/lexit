import { cx } from "class-variance-authority";
import { useMutation } from "convex/react";
import { Trash2Icon, Volume2 } from "lucide-react";
import { memo, useState } from "react";
import toast from "react-hot-toast";
import { api } from "../../convex/_generated/api";
import type { WordStatus } from "../../convex/srs";
import { Button } from "./ui/button";

const STATUS_STYLES: Record<WordStatus, string> = {
  new: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  learning: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  mastered: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300",
};

interface WordCardProps {
  word: string;
  meaning: string;
  trigger: string;
  examples: string[];
  derivations: string[] | undefined;
  currentUserId: string | undefined;
  ownerId: string | undefined;
  status?: WordStatus;
  struggling?: boolean;
  dueLabel?: string;
}

const WordCard = memo(function WordCard({
  word,
  meaning,
  trigger,
  examples,
  derivations,
  currentUserId,
  ownerId,
  status,
  struggling,
  dueLabel,
}: WordCardProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const deleteWord = useMutation(api.words.deleteWord);

  const speakWord = () => {
    if (!window.speechSynthesis) {
      toast.error("Speech synthesis not supported in your browser");
      return;
    }

    // Cancel any ongoing speech synthesis
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(word);
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = (event) => {
      toast.error(event.error);
      setIsSpeaking(false);
    };

    window.speechSynthesis.speak(utterance);
  };
  const isOwner = ownerId === currentUserId;
  return (
    <div className="relative mx-10 py-2 px-5 mb-5 border border-zinc-300 dark:border-zinc-800 rounded-sm dark:text-gray-300">
      {isOwner && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => deleteWord({ word })}
          className="absolute top-2 right-2"
        >
          <Trash2Icon size={16} className="text-red-500" />
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <h2 className="text-xl font-semibold">{word}</h2>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => speakWord()}
          disabled={isSpeaking}
        >
          <Volume2
            size={16}
            className={cx(
              "text-black dark:text-gray-300",
              isSpeaking && "text-gray-900 dark:text-gray-500",
            )}
          />
        </Button>
        {status && (
          <span
            className={cx(
              "text-xs px-2 py-0.5 rounded-sm font-medium capitalize",
              STATUS_STYLES[status],
            )}
          >
            {status}
          </span>
        )}
        {struggling && (
          <span className="text-xs px-2 py-0.5 rounded-sm font-medium bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
            struggling
          </span>
        )}
        {dueLabel && (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            next review {dueLabel}
          </span>
        )}
      </div>
      <p className="italic mb-2">{meaning}</p>
      <ul className="list-disc list-inside">
        {examples.map((example, index) => {
          const regex = new RegExp(`\\b${word}\\w*`, "gi");
          const parts = example.split(regex);
          const matches = example.match(regex) || [];

          return (
            <li key={index} className="mb-1">
              <span>
                {parts.map((part, i) => (
                  <span key={i}>
                    {part}
                    {i < matches.length && (
                      <strong className="font-semibold">{matches[i]}</strong>
                    )}
                  </span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>

      {derivations && derivations.length > 0 && (
        <p className="mt-5">
          <label className="block font-medium text-sm text-gray-700 dark:text-gray-400">
            Word Forms:{" "}
            <span className="ml-2 inline-flex max-w-full flex-wrap gap-1 align-middle">
              {derivations.slice(0, 5).map((d) => (
                <span
                  key={d}
                  className="mr-1 bg-slate-200 rounded-sm px-2 py-0.5 text-gray-700 font-medium"
                >
                  {d}
                </span>
              ))}
            </span>
          </label>
        </p>
      )}

      <p className="mt-4">
        {" "}
        <span className="font-bold">[TRIGGER] </span>{" "}
        <span className="italic"> {trigger} </span>
      </p>
    </div>
  );
});

export default WordCard;
