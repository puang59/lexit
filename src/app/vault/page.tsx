"use client";

import { SignInButton, useUser } from "@clerk/nextjs";
import { cx } from "class-variance-authority";
import { useQuery } from "convex/react";
import { ChevronDown, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import PageShell, { panel } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WordBrowser, { LetterBar } from "@/components/WordBrowser";
import WordDetail from "@/components/WordDetail";
import { CUSTOM_DECK_KEY, type DeckWord } from "@/lib/study";
import { api } from "../../../convex/_generated/api";
import {
  formatDue,
  isDue,
  isStruggling,
  type WordStatus,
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
  { id: "recent", label: "Recent" },
  { id: "alpha", label: "A–Z" },
  { id: "due", label: "Due soonest" },
];

// Same colors as the stats dashboard.
const STATUS_DOT: Record<WordStatus, string> = {
  new: "bg-[var(--series-new)]",
  learning: "bg-[var(--series-learning)]",
  mastered: "bg-[var(--series-mastered)]",
};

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
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [now] = useState(() => Date.now());

  const deck = useQuery(
    api.study.getStudyDeck,
    user ? { userId: user.id, scope: "vault" } : "skip",
  ) as DeckWord[] | undefined;

  const counts = useMemo(() => {
    const c = Object.fromEntries(FILTERS.map((f) => [f.id, 0])) as Record<
      Filter,
      number
    >;
    for (const w of deck ?? []) {
      for (const f of FILTERS) if (matchesFilter(w, f.id, now)) c[f.id]++;
    }
    return c;
  }, [deck, now]);

  const byStatus = useMemo(
    () => (deck ?? []).filter((w) => matchesFilter(w, filter, now)),
    [deck, filter, now],
  );

  const availableLetters = useMemo(
    () => new Set(byStatus.map((w) => w.word.charAt(0).toUpperCase())),
    [byStatus],
  );

  const filtered = useMemo(() => {
    if (!deck) return undefined;
    const q = query.trim().toLowerCase();
    const list = byStatus.filter(
      (w) =>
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
  }, [deck, byStatus, query, selectedLetter, sort]);

  const isFiltered = filter !== "all" || !!query.trim() || !!selectedLetter;

  const reviewThese = () => {
    if (!filtered?.length) return;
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
        if (event.target instanceof HTMLInputElement) {
          event.target.blur();
          return;
        }
        setQuery("");
        return;
      }
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (isLoaded && !user) {
    return (
      <PageShell>
        <div
          className={`${panel} h-full flex flex-col items-center justify-center gap-3 text-center p-6`}
        >
          <h1 className="text-3xl">Your vault</h1>
          <p className="text-zinc-500 max-w-sm">
            Sign in to keep your own collection of words and track how well you
            know each one.
          </p>
          <SignInButton>
            <Button>Sign In</Button>
          </SignInButton>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <WordBrowser
        items={filtered}
        header={
          <>
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-xl">
                Your vault{" "}
                <span className="text-sm text-zinc-500">
                  {deck ? deck.length : ""}
                </span>
              </h1>
              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    aria-label="Sort words"
                    className="appearance-none h-8 md:h-7 bg-transparent border border-zinc-200 dark:border-zinc-800 rounded-md pl-2 pr-6 text-xs font-sans text-zinc-600 dark:text-zinc-400 cursor-pointer"
                  >
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={12}
                    className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={reviewThese}
                  disabled={!filtered?.length}
                  className="cursor-pointer h-8 md:h-7"
                  title="Study the words in this list"
                >
                  <Play size={12} />
                  {isFiltered ? `Review ${filtered?.length ?? 0}` : "Review"}
                </Button>
              </div>
            </div>
            <div className="relative">
              <Input
                ref={searchInputRef}
                type="text"
                placeholder="Search your words"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 md:h-9 md:pr-10"
              />
              <kbd className="hidden md:block absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[11px] font-sans text-zinc-400">
                ⌘K
              </kbd>
            </div>
            <div className="flex gap-1 overflow-x-auto no-scrollbar">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={cx(
                    "shrink-0 rounded-full px-3 py-1 md:px-2.5 md:py-0.5 text-xs font-sans cursor-pointer transition-colors border",
                    filter === id
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-black dark:border-white"
                      : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900",
                  )}
                >
                  {label}
                  {deck && (
                    <span className="ml-1 opacity-60">{counts[id]}</span>
                  )}
                </button>
              ))}
            </div>
            <LetterBar
              selected={selectedLetter}
              onSelect={setSelectedLetter}
              available={availableLetters}
            />
          </>
        }
        renderMeta={(w) => (
          <span
            className={`shrink-0 size-2 rounded-full ${STATUS_DOT[wordStatus(w.review)]}`}
            title={wordStatus(w.review)}
          />
        )}
        empty={
          deck?.length === 0 ? (
            <span className="flex flex-col items-center gap-2">
              Your vault is empty.
              <Link href="/add-word" className="underline">
                Add your first word
              </Link>
            </span>
          ) : (
            "No words match these filters."
          )
        }
        renderDetail={(w, onBack) => (
          <WordDetail
            key={w._id}
            word={w}
            currentUserId={user?.id}
            saved={w.owner !== user?.id}
            status={wordStatus(w.review)}
            struggling={isStruggling(w.review)}
            dueLabel={w.review ? formatDue(w.review, now) : undefined}
            onBack={onBack}
          />
        )}
      />
    </PageShell>
  );
}
