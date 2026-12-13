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

/** The user's own words plus words they saved, most recently added first. */
async function vaultWords(ctx: QueryCtx, userId: string) {
  const owned = await ctx.db
    .query("words")
    .withIndex("by_owner", (q) => q.eq("owner", userId))
    .collect();
  const saves = await ctx.db
    .query("savedWords")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();

  const entries = owned.map((w) => ({ word: w, addedAt: w._creationTime }));
  const ownedIds = new Set(owned.map((w) => w._id));
  for (const save of saves) {
    if (ownedIds.has(save.wordId)) continue;
    const word = await ctx.db.get(save.wordId);
    if (word) entries.push({ word, addedAt: save._creationTime });
  }
  entries.sort((a, b) => b.addedAt - a.addedAt);
  return entries.map((e) => e.word);
}

/**
 * Words to study, each paired with the user's review state (null = never
 * reviewed). scope "vault" = words the user added or saved, "all" = every word.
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
    if (log) {
      await ctx.db.patch(log._id, {
        count: log.count + 1,
        [rating]: (log[rating] ?? 0) + 1,
      });
    } else {
      await ctx.db.insert("reviewLogs", {
        userId,
        day,
        count: 1,
        [rating]: 1,
      });
    }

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

async function findSave(ctx: QueryCtx, userId: string, wordId: Id<"words">) {
  return await ctx.db
    .query("savedWords")
    .withIndex("by_user_word", (q) =>
      q.eq("userId", userId).eq("wordId", wordId),
    )
    .first();
}

/** Ids of words the user saved from other people. */
export const getSavedWordIds = query({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const saves = await ctx.db
      .query("savedWords")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return saves.map((s) => s.wordId);
  },
});

export const saveWord = mutation({
  args: { userId: v.string(), wordId: v.id("words") },
  handler: async (ctx, { userId, wordId }) => {
    if (!userId || userId === "anonymous") throw new Error("Sign in required");
    const word = await ctx.db.get(wordId);
    if (!word) throw new Error("Word not found");
    if (word.owner === userId) return null;
    const existing = await findSave(ctx, userId, wordId);
    if (existing) return existing._id;
    return await ctx.db.insert("savedWords", { userId, wordId });
  },
});

export const unsaveWord = mutation({
  args: { userId: v.string(), wordId: v.id("words") },
  handler: async (ctx, { userId, wordId }) => {
    const existing = await findSave(ctx, userId, wordId);
    if (existing) await ctx.db.delete(existing._id);
    return !!existing;
  },
});

/** Everything the stats dashboard needs for one user. */
export const getStatsOverview = query({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const logs = await ctx.db
      .query("reviewLogs")
      .withIndex("by_user_day", (q) => q.eq("userId", userId))
      .collect();

    const reviewDocs = await ctx.db
      .query("reviews")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const reviews = [];
    for (const r of reviewDocs) {
      const word = await ctx.db.get(r.wordId);
      if (!word) continue;
      reviews.push({
        wordId: r.wordId,
        word: word.word,
        meaning: word.meaning,
        ...toReviewState(r),
      });
    }

    return {
      logs: logs.map((l) => ({
        day: l.day,
        count: l.count,
        forgot: l.forgot ?? 0,
        hard: l.hard ?? 0,
        good: l.good ?? 0,
      })),
      reviews,
    };
  },
});
