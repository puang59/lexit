"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Loader from "@/components/Loader";
import { panel } from "@/components/PageShell";
import { usePendingDeletes } from "@/store/states";
import type { Doc } from "../../convex/_generated/dataModel";

interface WordBrowserProps<T extends Doc<"words">> {
  /** undefined while loading. */
  items: T[] | undefined;
  /** Search, filters and actions shown above the list. */
  header: React.ReactNode;
  renderMeta?: (item: T) => React.ReactNode;
  renderDetail: (item: T, onBack: () => void) => React.ReactNode;
  empty: React.ReactNode;
  loadingMore?: boolean;
  onEndReached?: () => void;
}

/**
 * Two-panel word browser: a list on the left, the selected word on the right.
 * On small screens the detail replaces the list until "back" is pressed.
 * j/k or ↑/↓ move the selection.
 */
export default function WordBrowser<T extends Doc<"words">>({
  items,
  header,
  renderMeta,
  renderDetail,
  empty,
  loadingMore,
  onEndReached,
}: WordBrowserProps<T>) {
  const pendingDeletes = usePendingDeletes((s) => s.words);
  const visible = useMemo(
    () => (items ?? []).filter((w) => !pendingDeletes.has(w.word)),
    [items, pendingDeletes],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDetailOnMobile, setShowDetailOnMobile] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const selected =
    visible.find((w) => w._id === selectedId) ?? visible[0] ?? null;

  const select = (id: string) => {
    setSelectedId(id);
    setShowDetailOnMobile(true);
  };

  // Keep the selected row visible and start the detail at the top.
  useEffect(() => {
    if (!selected) return;
    listRef.current
      ?.querySelector(`[data-id="${selected._id}"]`)
      ?.scrollIntoView({ block: "nearest" });
    detailRef.current?.scrollTo({ top: 0 });
  }, [selected]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        visible.length === 0
      )
        return;
      const down = e.key === "j" || e.key === "ArrowDown";
      const up = e.key === "k" || e.key === "ArrowUp";
      if (!down && !up) return;
      e.preventDefault();
      const index = selected
        ? visible.findIndex((w) => w._id === selected._id)
        : -1;
      const next = Math.min(
        visible.length - 1,
        Math.max(0, index + (down ? 1 : -1)),
      );
      setSelectedId(visible[next]._id);
      if (down && next >= visible.length - 3) onEndReached?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [visible, selected, onEndReached]);

  // Prev/next for phones, where the list is hidden behind the detail view.
  const selectedIndex = selected
    ? visible.findIndex((w) => w._id === selected._id)
    : -1;
  const step = (delta: number) => {
    const next = selectedIndex + delta;
    if (next < 0 || next >= visible.length) return;
    setSelectedId(visible[next]._id);
    if (delta > 0 && next >= visible.length - 3) onEndReached?.();
  };
  const navButton =
    "flex-1 h-11 inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 active:bg-zinc-100 dark:active:bg-zinc-900 disabled:opacity-40 cursor-pointer";

  const handleScroll = () => {
    const el = listRef.current;
    if (!el || !onEndReached) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) onEndReached();
  };

  return (
    <div className="h-full grid md:grid-cols-[minmax(280px,360px)_1fr] gap-4">
      {/* List */}
      <section
        className={`${panel} min-h-0 flex-col overflow-hidden ${
          showDetailOnMobile && selected ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="shrink-0 p-4 md:p-3 flex flex-col gap-3 md:gap-2.5 border-b border-zinc-200 dark:border-zinc-800">
          {header}
        </div>
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto p-2 md:p-1.5"
        >
          {items === undefined ? (
            <div className="py-10">
              <Loader />
            </div>
          ) : visible.length === 0 ? (
            <div className="py-10 px-4 text-center text-zinc-500">{empty}</div>
          ) : (
            <ul className="flex flex-col gap-1 md:gap-0.5">
              {visible.map((w) => {
                const active = selected?._id === w._id;
                return (
                  <li key={w._id}>
                    <button
                      type="button"
                      data-id={w._id}
                      onClick={() => select(w._id)}
                      className={`w-full text-left rounded-lg px-3 py-3 md:py-2 cursor-pointer transition-colors ${
                        active
                          ? "bg-zinc-100 dark:bg-zinc-800/80"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-lg leading-tight truncate">
                          {w.word}
                        </span>
                        {renderMeta?.(w)}
                      </span>
                      <span className="block mt-0.5 md:mt-0 text-sm text-zinc-500 truncate">
                        {w.meaning}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {loadingMore && (
            <div className="py-3">
              <Loader />
            </div>
          )}
        </div>
      </section>

      {/* Detail */}
      <section
        className={`${panel} min-h-0 flex-col overflow-hidden ${
          showDetailOnMobile && selected ? "flex" : "hidden md:flex"
        }`}
      >
        <div
          ref={detailRef}
          className="flex-1 min-h-0 overflow-y-auto px-5 py-6 sm:p-10"
        >
          {selected ? (
            renderDetail(selected, () => setShowDetailOnMobile(false))
          ) : (
            <div className="h-full flex items-center justify-center text-zinc-400">
              {items === undefined ? <Loader /> : "Select a word"}
            </div>
          )}
        </div>
        {selected && (
          <footer className="md:hidden shrink-0 flex items-center gap-3 border-t border-zinc-200 dark:border-zinc-800 p-3">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={selectedIndex <= 0}
              className={navButton}
            >
              <ChevronLeft size={18} /> Prev
            </button>
            <span className="shrink-0 min-w-12 text-center text-xs font-sans tabular-nums text-zinc-400">
              {selectedIndex + 1} / {visible.length}
            </span>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={selectedIndex >= visible.length - 1}
              className={navButton}
            >
              Next <ChevronRight size={18} />
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}

/** Compact A–Z filter. Letters not in `available` are disabled. */
export function LetterBar({
  selected,
  onSelect,
  available,
}: {
  selected: string | null;
  onSelect: (letter: string | null) => void;
  available?: Set<string>;
}) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const base =
    "shrink-0 min-w-6 h-6 px-1 rounded text-xs font-sans cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-default";
  return (
    <div className="hidden md:flex gap-0.5 overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={() => onSelect(null)}
        className={`${base} px-1.5 ${
          selected === null
            ? "bg-zinc-900 text-white dark:bg-white dark:text-black"
            : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        }`}
      >
        All
      </button>
      {letters.map((l) => (
        <button
          key={l}
          type="button"
          disabled={available ? !available.has(l) : false}
          onClick={() => onSelect(selected === l ? null : l)}
          className={`${base} ${
            selected === l
              ? "bg-zinc-900 text-white dark:bg-white dark:text-black"
              : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
