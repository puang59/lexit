import { cx } from "class-variance-authority";
import { useMutation } from "convex/react";
import { Bookmark, BookmarkCheck, Trash2Icon, Volume2 } from "lucide-react";
import { memo, useState } from "react";
import toast from "react-hot-toast";
import { speak } from "@/lib/speech";
import { usePendingDeletes } from "@/store/states";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { WordStatus } from "../../convex/srs";
import { Button } from "./ui/button";

const UNDO_WINDOW_MS = 5000;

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
  /** Needed for saving someone else's word to your vault. */
  wordId?: Id<"words">;
  saved?: boolean;
  partOfSpeech?: string[];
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
  wordId,
  saved,
  partOfSpeech,
}: WordCardProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const deleteWord = useMutation(api.words.deleteWord);
  const saveWord = useMutation(api.study.saveWord);
  const unsaveWord = useMutation(api.study.unsaveWord);
  const pendingDelete = usePendingDeletes((s) => s.words.has(word));
  const markPending = usePendingDeletes((s) => s.add);
  const clearPending = usePendingDeletes((s) => s.remove);

  // Hide the card right away and only delete once the undo window passes.
  const handleDelete = () => {
    markPending(word);
    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      try {
        await deleteWord({ word });
      } catch (err) {
        toast.error((err as Error).message || `Couldn't delete "${word}"`);
      } finally {
        clearPending(word);
      }
    }, UNDO_WINDOW_MS);

    toast(
      (t) => (
        <span className="flex items-center gap-3">
          Deleted &quot;{word}&quot;
          <button
            type="button"
            className="font-semibold underline cursor-pointer"
            onClick={() => {
              undone = true;
              clearTimeout(timer);
              clearPending(word);
              toast.dismiss(t.id);
            }}
          >
            Undo
          </button>
        </span>
      ),
      { duration: UNDO_WINDOW_MS },
    );
  };

  const speakWord = () =>
    speak(word, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });

  const isOwner = !!currentUserId && ownerId === currentUserId;
  const canSave = !!currentUserId && !isOwner && !!wordId;

  const toggleSave = async () => {
    if (!currentUserId || !wordId || saving) return;
    setSaving(true);
    try {
      if (saved) {
        await unsaveWord({ userId: currentUserId, wordId });
        toast.success(`Removed "${word}" from your vault`);
      } else {
        await saveWord({ userId: currentUserId, wordId });
        toast.success(`Saved "${word}" to your vault`);
      }
    } catch (err) {
      toast.error((err as Error).message || "Something went wrong");
    } finally {
      setSaving(false);
    }
  };
  if (pendingDelete) return null;

  return (
    <div className="relative mx-10 py-2 px-5 mb-5 border border-zinc-300 dark:border-zinc-800 rounded-sm dark:text-gray-300">
      {isOwner && (
        <Button
          variant="ghost"
          size="icon"
          onClick={handleDelete}
          aria-label={`Delete ${word}`}
          className="absolute top-2 right-2"
        >
          <Trash2Icon size={16} className="text-red-500" />
        </Button>
      )}
      {canSave && (
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSave}
          disabled={saving}
          className="absolute top-2 right-2 cursor-pointer"
          aria-label={saved ? "Remove from my vault" : "Save to my vault"}
          title={saved ? "Remove from my vault" : "Save to my vault"}
        >
          {saved ? (
            <BookmarkCheck size={16} className="text-green-600" />
          ) : (
            <Bookmark size={16} />
          )}
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <h2 className="text-xl font-semibold">{word}</h2>
        {partOfSpeech && partOfSpeech.length > 0 && (
          <span className="text-sm italic text-zinc-500 dark:text-zinc-400">
            {partOfSpeech.join(", ")}
          </span>
        )}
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
