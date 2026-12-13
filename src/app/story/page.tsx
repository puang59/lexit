"use client";

import {
  SignedIn,
  SignedOut,
  SignInButton,
  SignUpButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { LoaderPinwheel } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import HelpDialog from "@/components/HelpDialog";
import NavBar from "@/components/NavBar";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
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
    <p className="text-lg leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-line">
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

        <div className="flex flex-col flex-1 w-full max-w-2xl mx-auto px-6 pt-6 pb-20 overflow-y-auto">
          <h1 className="text-2xl font-bold">Story mode</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
            Read {user ? "your words" : "Lexit words"} in context. Try to work
            out each underlined word before checking its meaning.
          </p>

          {!deck ? (
            <p className="mt-10 text-zinc-500">Loading words...</p>
          ) : deck.length === 0 ? (
            <div className="mt-10 flex flex-col items-start gap-3">
              <p className="text-zinc-500">
                Your vault is empty — add a few words first.
              </p>
              <Link href="/add-word">
                <Button>Add a word</Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="mt-6 flex gap-2">
                <Button
                  onClick={generate}
                  disabled={loading}
                  className="cursor-pointer"
                >
                  {story ? "New story" : "Write me a story"}{" "}
                  <span className="opacity-60">[n]</span>
                </Button>
                {story && (
                  <Button
                    variant="outline"
                    onClick={() => setShowMeanings((s) => !s)}
                    className="cursor-pointer"
                  >
                    {showMeanings ? "Hide meanings" : "Show meanings"}{" "}
                    <span className="opacity-60">[m]</span>
                  </Button>
                )}
              </div>

              {loading && (
                <div className="flex items-center mt-8 text-gray-500">
                  <LoaderPinwheel className="animate-spin mr-2" />
                  <p>Writing a story with your words...</p>
                </div>
              )}

              {story && !loading && (
                <div className="mt-8 border-2 border-dotted border-zinc-300 dark:border-zinc-700 rounded-lg p-5 sm:p-7">
                  <StoryText story={story} words={words} />
                </div>
              )}

              {story && !loading && showMeanings && (
                <ul className="mt-6 flex flex-col gap-2">
                  {words.map((w) => (
                    <li key={w._id}>
                      <span className="font-semibold">{w.word}</span>{" "}
                      <span className="text-zinc-600 dark:text-zinc-400">
                        — {w.meaning}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <HelpDialog />
      </main>
    </SmoothFadeLayout>
  );
}
