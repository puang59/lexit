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
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import AlphabetFilter from "@/components/AlphabetFilter";
import Loader from "@/components/Loader";
import NavBar from "@/components/NavBar";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WordCard from "@/components/WordCard";
import { CUSTOM_DECK_KEY, type DeckWord } from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import {
  formatDue,
  isDue,
  isStruggling,
  wordStatus,
} from "../../../convex/srs";

type Filter = "all" | "due" | "new" | "learning" | "mastered" | "struggling";
type Sort = "recent" | "alpha" | "due";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "due", label: "Due" },
  { id: "new", label: "New" },
  { id: "learning", label: "Learning" },
  { id: "mastered", label: "Mastered" },
  { id: "struggling", label: "Struggling" },
];

const SORTS: { id: Sort; label: string }[] = [
  { id: "recent", label: "Recently added" },
  { id: "alpha", label: "A–Z" },
  { id: "due", label: "Due soonest" },
];

const PAGE_SIZE = 20;

function matchesFilter(w: DeckWord, filter: Filter, now: number) {
  switch (filter) {
    case "all":
      return true;
    case "due":
      return isDue(w.review, now);
    case "struggling":
      return isStruggling(w.review);
    default:
      return wordStatus(w.review) === filter;
  }
}

export default function Vault() {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const wordListRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [now] = useState(() => Date.now());

  const deck = useQuery(
    api.study.getStudyDeck,
    user ? { userId: user.id, scope: "vault" } : "skip",
  ) as DeckWord[] | undefined;

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: 0,
      due: 0,
      new: 0,
      learning: 0,
      mastered: 0,
      struggling: 0,
    };
    for (const w of deck ?? []) {
      for (const f of FILTERS) if (matchesFilter(w, f.id, now)) c[f.id]++;
    }
    return c;
  }, [deck, now]);

  const filtered = useMemo(() => {
    if (!deck) return [];
    const q = query.trim().toLowerCase();
    const list = deck.filter(
      (w) =>
        matchesFilter(w, filter, now) &&
        (!q || w.word.toLowerCase().includes(q)) &&
        (!selectedLetter || w.word.charAt(0).toUpperCase() === selectedLetter),
    );
    if (sort === "alpha") list.sort((a, b) => a.word.localeCompare(b.word));
    else if (sort === "due")
      list.sort(
        (a, b) =>
          (a.review?.dueAt ?? Number.POSITIVE_INFINITY) -
          (b.review?.dueAt ?? Number.POSITIVE_INFINITY),
      );
    return list;
  }, [deck, query, selectedLetter, filter, sort, now]);

  // Words available for the letter filter respect the other filters.
  const letterSource = useMemo(
    () => (deck ?? []).filter((w) => matchesFilter(w, filter, now)),
    [deck, filter, now],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset paging when filters change
  useEffect(() => {
    setVisible(PAGE_SIZE);
    wordListRef.current?.scrollTo({ top: 0 });
  }, [query, selectedLetter, filter, sort]);

  const handleScroll = () => {
    const el = wordListRef.current;
    if (!el || visible >= filtered.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
      setVisible((v) => v + PAGE_SIZE);
    }
  };

  const reviewThese = () => {
    if (filtered.length === 0) return;
    sessionStorage.setItem(
      CUSTOM_DECK_KEY,
      JSON.stringify(filtered.map((w) => w._id)),
    );
    router.push("/flashcard?deck=custom");
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (event.key === "Escape") {
        if (
          event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement
        ) {
          event.target.blur();
          return;
        }
        setQuery("");
        return;
      }

      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isFiltered = filter !== "all" || !!query.trim() || !!selectedLetter;

  return (
    <SmoothFadeLayout>
      <main className="flex flex-col items-center justify-center text-black h-screen overflow-hidden">
        <header className="flex justify-end items-center p-4 gap-4 h-16 w-full max-w-3xl mx-auto">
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

        <div className="flex flex-col justify-center items-center mt-5 w-full max-w-3xl mx-auto px-6 dark:text-gray-300">
          <h1 className="text-2xl font-bold">Word Vault</h1>
          {user && (
            <p className="mt-2 text-gray-600 dark:text-gray-400">
              Welcome, {user.firstName}! Here are your saved words.
            </p>
          )}

          {isLoaded && !user ? (
            <div className="mt-10 flex flex-col items-center gap-3 text-center">
              <p className="text-gray-600 dark:text-gray-400">
                Sign in to see your saved words and track your progress.
              </p>
              <SignInButton>
                <Button>Sign In</Button>
              </SignInButton>
            </div>
          ) : (
            <>
              {/* Search Input */}
              <form
                className="flex mb-3 mt-4 gap-2 w-full"
                onSubmit={(e) => e.preventDefault()}
              >
                <div className="relative flex-1">
                  <Input
                    ref={searchInputRef}
                    type="text"
                    placeholder="search your words"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <kbd className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none bg-gray-100 text-gray-500 text-xs px-1.5 py-0.5 rounded border">
                    ⌘K
                  </kbd>
                </div>
                <Button type="submit" className="cursor-pointer">
                  search
                </Button>
              </form>

              {/* Status filters, sort, review */}
              <div className="flex flex-wrap items-center justify-between gap-2 w-full mb-4 text-sm">
                <div className="flex flex-wrap gap-1">
                  {FILTERS.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={`px-2.5 py-1 rounded-sm border cursor-pointer transition-colors ${
                        filter === id
                          ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
                          : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
                      }`}
                    >
                      {label}{" "}
                      <span className="opacity-60">
                        {deck ? counts[id] : ""}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    aria-label="Sort words"
                    className="border border-zinc-300 dark:border-zinc-700 bg-transparent rounded-sm px-2 py-1 cursor-pointer"
                  >
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    onClick={reviewThese}
                    disabled={filtered.length === 0}
                    className="cursor-pointer"
                  >
                    {isFiltered
                      ? `Review these (${filtered.length})`
                      : "Review all"}
                  </Button>
                </div>
              </div>

              {/* Words List */}
              <div
                ref={wordListRef}
                onScroll={handleScroll}
                className="w-full max-w-3xl mx-auto max-h-[50vh] overflow-y-auto"
                data-word-list
              >
                {!deck ? (
                  <Loader />
                ) : filtered.length > 0 ? (
                  <ul>
                    {filtered.slice(0, visible).map((word) => (
                      <WordCard
                        key={word._id}
                        word={word.word}
                        meaning={word.meaning}
                        trigger={word.trigger}
                        examples={word.examples}
                        derivations={word.derivation}
                        currentUserId={user?.id}
                        ownerId={word.owner}
                        wordId={word._id}
                        saved={word.owner !== user?.id}
                        partOfSpeech={word.partOfSpeech}
                        status={wordStatus(word.review)}
                        struggling={isStruggling(word.review)}
                        dueLabel={
                          word.review ? formatDue(word.review, now) : undefined
                        }
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="text-center text-gray-500 py-6">
                    {deck.length === 0
                      ? "Your vault is empty — add your first word!"
                      : "No words match these filters."}
                  </p>
                )}
              </div>

              {/* Alphabet Filter */}
              {letterSource.length > 0 && (
                <div className="mt-2">
                  <AlphabetFilter
                    words={letterSource}
                    selectedLetter={selectedLetter}
                    onLetterSelect={setSelectedLetter}
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <footer className="mt-auto mb-10 ml-auto mx-5"></footer>
      </main>
    </SmoothFadeLayout>
  );
}
