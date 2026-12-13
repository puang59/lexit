import type { Doc } from "../../convex/_generated/dataModel";
import { NEW_WORDS_PER_DAY, type ReviewState } from "../../convex/srs";

/** sessionStorage key holding word ids picked in the vault for a custom review. */
export const CUSTOM_DECK_KEY = "lexit:customDeck";

export type DeckWord = Doc<"words"> & { review: ReviewState | null };

/** Local calendar day as YYYY-MM-DD. */
export function localDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function startOfLocalDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Today's study queue: due reviews first (most overdue first), then a
 * limited number of never-seen words.
 */
export function buildQueue(deck: DeckWord[], now: number) {
  const dayStart = startOfLocalDay(new Date(now));
  const introducedToday = deck.filter(
    (w) => w.review && w.review.firstReviewedAt >= dayStart,
  ).length;

  const due = deck
    .filter((w) => w.review && w.review.dueAt <= now)
    .sort((a, b) => (a.review?.dueAt ?? 0) - (b.review?.dueAt ?? 0));

  const newLimit = Math.max(0, NEW_WORDS_PER_DAY - introducedToday);
  // Deck comes newest-first; introduce oldest words first.
  const fresh = deck
    .filter((w) => !w.review)
    .reverse()
    .slice(0, newLimit);

  const comingSoon = deck.filter(
    (w) =>
      w.review && w.review.dueAt > now && w.review.dueAt - now < 60 * 60 * 1000,
  ).length;

  return { queue: [...due, ...fresh], comingSoon };
}

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
