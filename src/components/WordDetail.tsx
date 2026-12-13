"use client";

import { cx } from "class-variance-authority";
import { useMutation } from "convex/react";
import {
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  Trash2Icon,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import Highlighted from "@/components/Highlighted";
import { speak } from "@/lib/speech";
import { usePendingDeletes } from "@/store/states";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import type { WordStatus } from "../../convex/srs";

const UNDO_WINDOW_MS = 5000;

export const STATUS_STYLES: Record<WordStatus, string> = {
  new: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  learning:
    "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  mastered:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
};

const iconButton =
  "inline-flex items-center justify-center size-9 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50";

const label =
  "text-[11px] font-sans font-medium uppercase tracking-wider text-zinc-400 mb-2";

interface WordDetailProps {
  word: Doc<"words">;
  currentUserId: string | undefined;
  saved?: boolean;
  status?: WordStatus;
  struggling?: boolean;
  dueLabel?: string;
  /** Shown on small screens to go back to the list. */
  onBack?: () => void;
}

export default function WordDetail({
  word,
  currentUserId,
  saved,
  status,
  struggling,
  dueLabel,
  onBack,
}: WordDetailProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const deleteWord = useMutation(api.words.deleteWord);
  const saveWord = useMutation(api.study.saveWord);
  const unsaveWord = useMutation(api.study.unsaveWord);
  const markPending = usePendingDeletes((s) => s.add);
  const clearPending = usePendingDeletes((s) => s.remove);

  const isOwner = !!currentUserId && word.owner === currentUserId;
  const canSave = !!currentUserId && !isOwner;

  const toggleSave = async () => {
    if (!currentUserId || saving) return;
    setSaving(true);
    try {
      if (saved) {
        await unsaveWord({ userId: currentUserId, wordId: word._id });
        toast.success(`Removed "${word.word}" from your vault`);
      } else {
        await saveWord({ userId: currentUserId, wordId: word._id });
        toast.success(`Saved "${word.word}" to your vault`);
      }
    } catch (err) {
      toast.error((err as Error).message || "Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  // Hide the word right away and only delete once the undo window passes.
  const handleDelete = () => {
    const name = word.word;
    markPending(name);
    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      try {
        await deleteWord({ word: name });
      } catch (err) {
        toast.error((err as Error).message || `Couldn't delete "${name}"`);
      } finally {
        clearPending(name);
      }
    }, UNDO_WINDOW_MS);

    toast(
      (t) => (
        <span className="flex items-center gap-3">
          Deleted &quot;{name}&quot;
          <button
            type="button"
            className="font-semibold underline cursor-pointer"
            onClick={() => {
              undone = true;
              clearTimeout(timer);
              clearPending(name);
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

  const derivations = word.derivation ?? [];

  return (
    <article className="flex flex-col gap-7">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="md:hidden -mb-3 flex items-center gap-1 text-sm text-zinc-500 cursor-pointer"
        >
          <ChevronLeft size={16} /> All words
        </button>
      )}

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="text-4xl sm:text-5xl tracking-tight break-words mr-1">
            {word.word}
          </h2>
          <div className="flex items-center">
            <button
              type="button"
              className={iconButton}
              onClick={() =>
                speak(word.word, {
                  onStart: () => setIsSpeaking(true),
                  onEnd: () => setIsSpeaking(false),
                })
              }
              disabled={isSpeaking}
              aria-label={`Pronounce ${word.word}`}
              title="Pronounce"
            >
              <Volume2 size={18} />
            </button>
            {canSave && (
              <button
                type="button"
                className={iconButton}
                onClick={toggleSave}
                disabled={saving}
                aria-label={saved ? "Remove from my vault" : "Save to my vault"}
                title={saved ? "Remove from my vault" : "Save to my vault"}
              >
                {saved ? (
                  <BookmarkCheck size={18} className="text-green-600" />
                ) : (
                  <Bookmark size={18} />
                )}
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                className={cx(iconButton, "hover:text-red-600")}
                onClick={handleDelete}
                aria-label={`Delete ${word.word}`}
                title="Delete"
              >
                <Trash2Icon size={17} />
              </button>
            )}
          </div>
        </div>

        {(!!word.partOfSpeech?.length || status || struggling || dueLabel) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {!!word.partOfSpeech?.length && (
              <span className="italic text-zinc-500">
                {word.partOfSpeech.join(", ")}
              </span>
            )}
            {status && (
              <span
                className={cx(
                  "text-xs font-sans px-2 py-0.5 rounded-full capitalize",
                  STATUS_STYLES[status],
                )}
              >
                {status}
              </span>
            )}
            {struggling && (
              <span className="text-xs font-sans px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                struggling
              </span>
            )}
            {dueLabel && (
              <span className="text-xs font-sans text-zinc-400">
                next review {dueLabel}
              </span>
            )}
          </div>
        )}
      </header>

      <section>
        <p className={label}>Meaning</p>
        <p className="text-2xl leading-snug">{word.meaning}</p>
      </section>

      {word.examples?.length > 0 && (
        <section>
          <p className={label}>In a sentence</p>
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
        </section>
      )}

      {word.trigger && (
        <section>
          <p className={label}>Memory trigger</p>
          <p className="text-lg italic text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900 rounded-lg px-4 py-3">
            {word.trigger}
          </p>
        </section>
      )}

      {derivations.length > 0 && (
        <section>
          <p className={label}>Word forms</p>
          <div className="flex flex-wrap gap-1.5">
            {derivations.slice(0, 6).map((d) => (
              <span
                key={d}
                className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-zinc-700 dark:text-zinc-300"
              >
                {d}
              </span>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
