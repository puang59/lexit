// Spaced-repetition scheduling (a simplified SM-2 with three ratings).
// Pure functions only — imported by Convex mutations and by the client.

export type Rating = "forgot" | "hard" | "good";

export type ReviewState = {
  ease: number;
  interval: number; // days
  reps: number;
  lapses: number;
  dueAt: number; // ms epoch
  lastReviewedAt: number;
  firstReviewedAt: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_EASE = 1.3;
const DEFAULT_EASE = 2.5;
const RELEARN_DELAY_MS = 10 * 60 * 1000;

export const MASTERED_INTERVAL_DAYS = 21;
export const NEW_WORDS_PER_DAY = 10;

export function schedule(
  prev: ReviewState | null,
  rating: Rating,
  now: number,
): ReviewState {
  const ease = prev?.ease ?? DEFAULT_EASE;
  const interval = prev?.interval ?? 0;
  const reps = prev?.reps ?? 0;
  const lapses = prev?.lapses ?? 0;
  const firstReviewedAt = prev?.firstReviewedAt ?? now;

  if (rating === "forgot") {
    return {
      ease: Math.max(MIN_EASE, ease - 0.2),
      interval: 0,
      reps: 0,
      lapses: prev ? lapses + 1 : 0,
      dueAt: now + RELEARN_DELAY_MS,
      lastReviewedAt: now,
      firstReviewedAt,
    };
  }

  let nextInterval: number;
  let nextEase = ease;
  if (rating === "hard") {
    nextInterval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
    nextEase = Math.max(MIN_EASE, ease - 0.15);
  } else {
    nextInterval =
      reps === 0
        ? 1
        : reps === 1
          ? 3
          : Math.max(1, Math.round(interval * ease));
  }

  return {
    ease: nextEase,
    interval: nextInterval,
    reps: reps + 1,
    lapses,
    dueAt: now + nextInterval * DAY_MS,
    lastReviewedAt: now,
    firstReviewedAt,
  };
}

export type WordStatus = "new" | "learning" | "mastered";

export function wordStatus(review: ReviewState | null | undefined): WordStatus {
  if (!review) return "new";
  if (review.interval >= MASTERED_INTERVAL_DAYS) return "mastered";
  return "learning";
}

export function isStruggling(review: ReviewState | null | undefined): boolean {
  if (!review) return false;
  return review.lapses >= 2 || review.ease < 2.0;
}

export function isDue(review: ReviewState | null | undefined, now: number) {
  return !!review && review.dueAt <= now;
}

/** Human-friendly "next review" label, e.g. "in 3d". */
export function formatDue(review: ReviewState | null | undefined, now: number) {
  if (!review) return "new";
  const diff = review.dueAt - now;
  if (diff <= 0) return "due now";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}
