import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type QueryCtx, query } from "./_generated/server";
import { type ReviewState, schedule } from "./srs";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toReviewState(r: Doc<"reviews">): ReviewState {
  return {
    ease: r.ease,
    interval: r.interval,
    reps: r.reps,
    lapses: r.lapses,
    dueAt: r.dueAt,
    lastReviewedAt: r.lastReviewedAt,
    firstReviewedAt: r.firstReviewedAt,
  };
}

async function reviewsByWord(ctx: QueryCtx, userId: string) {
  const reviews = await ctx.db
    .query("reviews")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const map = new Map<Id<"words">, ReviewState>();
  for (const r of reviews) map.set(r.wordId, toReviewState(r));
  return map;
}

async function vaultWords(ctx: QueryCtx, userId: string) {
  return await ctx.db
    .query("words")
    .withIndex("by_owner", (q) => q.eq("owner", userId))
    .order("desc")
    .collect();
}

/**
 * Words to study, each paired with the user's review state (null = never
 * reviewed). scope "vault" = the user's own words, "all" = every word.
 */
export const getStudyDeck = query({
  args: {
    userId: v.optional(v.string()),
    scope: v.union(v.literal("vault"), v.literal("all")),
  },
  handler: async (ctx, { userId, scope }) => {
    let words: Doc<"words">[];
    if (scope === "vault") {
      if (!userId) return [];
      words = await vaultWords(ctx, userId);
    } else {
      words = await ctx.db.query("words").order("desc").collect();
    }

    const reviews = userId ? await reviewsByWord(ctx, userId) : new Map();
    return words.map((w) => ({ ...w, review: reviews.get(w._id) ?? null }));
  },
});

export const reviewWord = mutation({
  args: {
    userId: v.string(),
    wordId: v.id("words"),
    rating: v.union(v.literal("forgot"), v.literal("hard"), v.literal("good")),
    day: v.string(),
  },
  handler: async (ctx, { userId, wordId, rating, day }) => {
    if (!userId || userId === "anonymous") throw new Error("Sign in required");
    if (!DAY_RE.test(day)) throw new Error("Invalid day");
    if (!(await ctx.db.get(wordId))) throw new Error("Word not found");

    const existing = await ctx.db
      .query("reviews")
      .withIndex("by_user_word", (q) =>
        q.eq("userId", userId).eq("wordId", wordId),
      )
      .first();

    const next = schedule(
      existing ? toReviewState(existing) : null,
      rating,
      Date.now(),
    );

    if (existing) await ctx.db.patch(existing._id, next);
    else await ctx.db.insert("reviews", { userId, wordId, ...next });

    const log = await ctx.db
      .query("reviewLogs")
      .withIndex("by_user_day", (q) => q.eq("userId", userId).eq("day", day))
      .first();
    if (log) await ctx.db.patch(log._id, { count: log.count + 1 });
    else await ctx.db.insert("reviewLogs", { userId, day, count: 1 });

    return next;
  },
});

function previousDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Reviews done today and the current daily streak. */
export const getStudyStats = query({
  args: { userId: v.string(), today: v.string() },
  handler: async (ctx, { userId, today }) => {
    if (!DAY_RE.test(today)) return { todayCount: 0, streak: 0 };

    const logs = await ctx.db
      .query("reviewLogs")
      .withIndex("by_user_day", (q) => q.eq("userId", userId))
      .collect();
    const counts = new Map(logs.map((l) => [l.day, l.count]));

    const todayCount = counts.get(today) ?? 0;
    // A streak survives until the end of today even if today has no reviews yet.
    let day = todayCount > 0 ? today : previousDay(today);
    let streak = 0;
    while ((counts.get(day) ?? 0) > 0) {
      streak++;
      day = previousDay(day);
    }
    return { todayCount, streak };
  },
});
