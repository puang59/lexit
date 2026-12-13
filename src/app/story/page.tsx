"use client";

import { useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { LoaderPinwheel } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import PageShell, { panel } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { type DeckWord, escapeRegExp } from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import { isDue, isStruggling, wordStatus } from "../../../convex/srs";

const WORDS_PER_STORY = 5;

function shuffle<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Prefer words the user is weakest on, then fill with the rest. */
function pickWords(deck: DeckWord[], now: number) {
  const struggling = deck.filter((w) => isStruggling(w.review));
  const due = deck.filter(
    (w) => !isStruggling(w.review) && isDue(w.review, now),
  );
  const learning = deck.filter(
    (w) =>
      !isStruggling(w.review) &&
      !isDue(w.review, now) &&
      wordStatus(w.review) === "learning",
  );
  const picked = new Set<DeckWord>();
  for (const group of [struggling, due, learning, deck]) {
    for (const w of shuffle(group)) {
      if (picked.size >= WORDS_PER_STORY) break;
      picked.add(w);
    }
  }
  return [...picked];
}

function StoryText({ story, words }: { story: string; words: DeckWord[] }) {
  const parts = useMemo(() => {
    if (words.length === 0) return [story];
    const pattern = words
      .map((w) =>
        escapeRegExp(
          w.word.toLowerCase().slice(0, Math.max(4, w.word.length - 2)),
        ),
      )
      .join("|");
    return story.split(new RegExp(`(\\b(?:${pattern})\\w*)`, "gi"));
  }, [story, words]);

  const meaningFor = (text: string) => {
    const t = text.toLowerCase();
    return words.find((w) =>
      t.startsWith(
        w.word.toLowerCase().slice(0, Math.max(4, w.word.length - 2)),
      ),
    )?.meaning;
  };

  return (
    <p className="leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-line">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark
            // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
            key={i}
            title={meaningFor(part)}
            className="bg-transparent font-semibold underline decoration-dotted underline-offset-4 text-inherit cursor-help"
          >
            {part}
          </mark>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

export default function StoryPage() {
  const { user, isLoaded } = useUser();
  const deck = useQuery(
    api.study.getStudyDeck,
    isLoaded ? { userId: user?.id, scope: user ? "vault" : "all" } : "skip",
  ) as DeckWord[] | undefined;

  const [words, setWords] = useState<DeckWord[]>([]);
  const [story, setStory] = useState("");
  const [loading, setLoading] = useState(false);
  const [showMeanings, setShowMeanings] = useState(false);
  const loadingRef = useRef(false);

  const generate = useCallback(async () => {
    if (!deck || deck.length === 0 || loadingRef.current) return;
    const picked = pickWords(deck, Date.now());
    loadingRef.current = true;
    setLoading(true);
    setShowMeanings(false);
    try {
      const res = await fetch("/api/generate-story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ words: picked.map((w) => w.word) }),
      });
      if (res.status === 429)
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      if (!res.ok) throw new Error("Couldn't write a story right now");
      const data = await res.json();
      setWords(picked);
      setStory(data.story);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [deck]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (e.key === "n") {
        e.preventDefault();
        generate();
      } else if (e.key === "m" && story) {
        e.preventDefault();
        setShowMeanings((s) => !s);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [generate, story]);

  const btn =
    "rounded-lg px-3 py-1.5 text-sm font-sans cursor-pointer transition-colors disabled:opacity-50";

  return (
    <PageShell>
      <div className="h-full flex flex-col gap-4 overflow-y-auto no-scrollbar md:grid md:grid-cols-[1fr_minmax(260px,340px)] md:auto-rows-[minmax(0,1fr)] md:overflow-hidden">
        {/* Story */}
        <section
          className={`${panel} shrink-0 md:shrink flex flex-col min-h-[360px]`}
        >
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 md:px-6 py-5 md:py-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h1 className="text-2xl leading-tight">Story mode</h1>
              <p className="text-sm text-zinc-500">
                Read {user ? "your words" : "Lexit words"} in context and guess
                each underlined one before checking.
              </p>
            </div>
            <button
              type="button"
              onClick={generate}
              disabled={loading || !deck?.length}
              className={`${btn} bg-zinc-900 text-white dark:bg-white dark:text-black`}
            >
              {story ? "New story" : "Write me a story"}
              <kbd className="hidden md:inline ml-1.5 text-[11px] opacity-60">
                n
              </kbd>
            </button>
          </header>
          <div className="flex-1 md:min-h-0 md:overflow-y-auto px-5 py-6 sm:p-10">
            {!deck ? (
              <p className="text-zinc-500">Loading words...</p>
            ) : deck.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-zinc-500">
                  Your vault is empty — add a few words first.
                </p>
                <Link href="/add-word">
                  <Button>Add a word</Button>
                </Link>
              </div>
            ) : loading ? (
              <div className="flex items-center text-zinc-500">
                <LoaderPinwheel className="animate-spin mr-2" />
                Writing a story with your words...
              </div>
            ) : story ? (
              <div className="max-w-2xl text-xl">
                <StoryText story={story} words={words} />
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-zinc-500">
                <p className="text-2xl text-zinc-800 dark:text-zinc-200">
                  Learn words the way you'd meet them
                </p>
                <p className="max-w-sm">
                  We'll pick up to {WORDS_PER_STORY} of{" "}
                  {user ? "your weakest words" : "Lexit's words"} and weave them
                  into a short story.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Words in this story */}
        <section
          className={`${panel} shrink-0 md:shrink flex flex-col min-h-[200px] md:min-h-[240px]`}
        >
          <header className="shrink-0 flex items-center justify-between gap-2 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h2 className="text-lg">Words in this story</h2>
            {story && !loading && (
              <button
                type="button"
                onClick={() => setShowMeanings((s) => !s)}
                className={`${btn} border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900`}
              >
                {showMeanings ? "Hide" : "Show"} meanings
                <kbd className="hidden md:inline ml-1.5 text-[11px] opacity-60">
                  m
                </kbd>
              </button>
            )}
          </header>
          <div className="flex-1 md:min-h-0 md:overflow-y-auto p-5">
            {story && !loading ? (
              <ul className="flex flex-col gap-4">
                {words.map((w) => (
                  <li key={w._id}>
                    <p className="text-lg leading-tight">{w.word}</p>
                    <p
                      className={`text-zinc-600 dark:text-zinc-400 transition-all ${
                        showMeanings ? "" : "blur-[6px] select-none"
                      }`}
                    >
                      {w.meaning}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500">
                The words used in your story will appear here.
              </p>
            )}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
