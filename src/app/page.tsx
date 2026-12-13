"use client";

import { useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import PageShell from "@/components/PageShell";
import { Input } from "@/components/ui/input";
import WordBrowser, { LetterBar } from "@/components/WordBrowser";
import WordDetail from "@/components/WordDetail";
import { useDebounce } from "@/hooks/useDebounce";
import { useSavedWordIds } from "@/hooks/useSavedWordIds";
import { useShortcuts } from "@/utility/KeyboardShortcutProvider";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";

const WORDS_PER_PAGE = 30;

export default function Home() {
  const { user } = useUser();
  const savedIds = useSavedWordIds(user?.id);

  const { query, setQuery, searchInputRef } = useShortcuts();
  const debounceQuery = useDebounce(query, 300);
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);

  const [allWords, setAllWords] = useState<Doc<"words">[] | undefined>();
  const [lastId, setLastId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);

  const words = useQuery(api.words.lazyLoadWords, {
    limit: WORDS_PER_PAGE,
    startsAfterId: lastId,
    searchQuery: debounceQuery || undefined,
    selectedLetter: selectedLetter || undefined,
  });
  const wordsCount = useQuery(api.words.getTotalWordCount);

  // biome-ignore lint/correctness/useExhaustiveDependencies: restart paging when filters change
  useEffect(() => {
    setAllWords(undefined);
    setLastId(undefined);
    setHasMore(true);
  }, [debounceQuery, selectedLetter]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: append each loaded page
  useEffect(() => {
    if (!words) return;
    setAllWords((prev) => {
      if (lastId === undefined || !prev) return words;
      const existing = new Set(prev.map((w) => w._id));
      return [...prev, ...words.filter((w) => !existing.has(w._id))];
    });
    if (words.length < WORDS_PER_PAGE) setHasMore(false);
  }, [words]);

  const loadingMore = lastId !== undefined && words === undefined;

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore || !allWords?.length) return;
    setLastId(allWords[allWords.length - 1]._id);
  }, [hasMore, loadingMore, allWords]);

  return (
    <PageShell>
      <WordBrowser
        items={allWords}
        loadingMore={loadingMore}
        onEndReached={loadMore}
        header={
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Image
                  src="/logo.png"
                  alt="Lexit"
                  width={36}
                  height={36}
                  className="hidden md:block dark:invert"
                />
                <span className="text-sm text-zinc-500">
                  {wordsCount ? `${wordsCount} words` : ""}
                </span>
              </div>
              <Link
                href="/add-word"
                className="inline-flex items-center gap-1 rounded-md bg-zinc-900 text-white dark:bg-white dark:text-black px-3 py-1.5 md:px-2.5 md:py-1 text-sm"
              >
                <Plus size={14} /> Add word
                <kbd className="hidden md:inline ml-1 text-[11px] font-sans opacity-60">
                  a
                </kbd>
              </Link>
            </div>
            <div className="relative">
              <Input
                ref={searchInputRef}
                type="text"
                placeholder="Search words"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 md:h-9 md:pr-10 dark:text-gray-300"
              />
              <kbd className="hidden md:block absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[11px] font-sans text-zinc-400">
                ⌘K
              </kbd>
            </div>
            <LetterBar selected={selectedLetter} onSelect={setSelectedLetter} />
          </>
        }
        empty={
          selectedLetter || debounceQuery ? "No words match." : "No words yet."
        }
        renderDetail={(w, onBack) => (
          <WordDetail
            key={w._id}
            word={w}
            currentUserId={user?.id}
            saved={savedIds.has(w._id)}
            onBack={onBack}
          />
        )}
      />
    </PageShell>
  );
}
