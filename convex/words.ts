import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";

export const createWord = mutation({
  args: {
    owner: v.string(),
    word: v.string(),
    meaning: v.string(),
    trigger: v.string(),
    examples: v.array(v.string()),
    derivation: v.array(v.string()),
    partOfSpeech: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("words", {
      owner: args.owner,
      word: args.word,
      meaning: args.meaning,
      trigger: args.trigger,
      examples: args.examples,
      derivation: args.derivation,
      ...(args.partOfSpeech?.length
        ? { partOfSpeech: args.partOfSpeech.slice(0, 4) }
        : {}),
    });
    return id;
  },
});

export const getWords = query({
  args: {},
  handler: async (ctx, args) => {
    const words = await ctx.db.query("words").collect();
    return words;
  },
});

export const lazyLoadWords = query({
  args: {
    limit: v.number(),
    startsAfterId: v.optional(v.string()),
    searchQuery: v.optional(v.string()),
    selectedLetter: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let allWords = await ctx.db.query("words").order("desc").collect();

    if (args.searchQuery) {
      const query = args.searchQuery.toLowerCase();
      allWords = allWords.filter((w) => w.word.toLowerCase().includes(query));
    }

    if (args.selectedLetter) {
      allWords = allWords.filter(
        (w) => w.word.charAt(0).toUpperCase() === args.selectedLetter,
      );
    }

    if (args.startsAfterId) {
      const startIndex = allWords.findIndex(
        (w) => w._id === args.startsAfterId,
      );
      if (startIndex !== -1) {
        return allWords.slice(startIndex + 1, startIndex + 1 + args.limit);
      }
      return [];
    }

    return allWords.slice(0, args.limit);
  },
});

export const getWordByName = query({
  args: { word: v.string() },
  handler: async (ctx, args) => {
    const allWords = await ctx.db.query("words").collect();
    return allWords.find(
      (w) => w.word.toLowerCase() === args.word.toLowerCase(),
    );
  },
});

export const deleteWord = mutation({
  args: { word: v.string() },
  handler: async (ctx, args) => {
    const word = await ctx.db
      .query("words")
      .withIndex("by_word", (q) => q.eq("word", args.word))
      .first();
    if (word) {
      // Remove vault saves and review history that point at this word.
      const saves = await ctx.db
        .query("savedWords")
        .withIndex("by_word", (q) => q.eq("wordId", word._id))
        .collect();
      for (const save of saves) await ctx.db.delete(save._id);
      const reviews = await ctx.db
        .query("reviews")
        .withIndex("by_word", (q) => q.eq("wordId", word._id))
        .collect();
      for (const review of reviews) await ctx.db.delete(review._id);

      await ctx.db.delete(word._id);
      return true;
    }
    return false;
  },
});

export const updateCount = mutation({
  args: {},
  handler: async (ctx) => {
    const metadata = await ctx.db.query("metadata").collect();
    let count = 0;
    if (metadata.length === 0) {
      count = 1;
      await ctx.db.insert("metadata", { word_count: count });
    } else {
      count = metadata[0].word_count + 1;
      await ctx.db.patch(metadata[0]._id, { word_count: count });
    }
    return count;
  },
});

export const getTotalWordCount = query({
  args: {},
  handler: async (ctx) => {
    const metadata = await ctx.db.query("metadata").collect();
    const count = metadata?.[0]?.word_count || 0;
    return count;
  },
});

export const getUserWord = query({
  args: { owner: v.string() },
  handler: async (ctx, args) => {
    const userWords = await ctx.db
      .query("words")
      .filter((q) => q.eq(q.field("owner"), args.owner))
      .collect();
    return userWords;
  },
});

export const lazyLoadUserWords = query({
  args: {
    owner: v.string(),
    limit: v.number(),
    startsAfterId: v.optional(v.string()),
    searchQuery: v.optional(v.string()),
    selectedLetter: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let allWords = await ctx.db
      .query("words")
      .filter((q) => q.eq(q.field("owner"), args.owner))
      .order("desc")
      .collect();

    if (args.searchQuery) {
      const query = args.searchQuery.toLowerCase();
      allWords = allWords.filter((w) => w.word.toLowerCase().includes(query));
    }

    if (args.selectedLetter) {
      allWords = allWords.filter(
        (w) => w.word.charAt(0).toUpperCase() === args.selectedLetter,
      );
    }

    if (args.startsAfterId) {
      const startIndex = allWords.findIndex(
        (w) => w._id === args.startsAfterId,
      );
      if (startIndex !== -1) {
        return allWords.slice(startIndex + 1, startIndex + 1 + args.limit);
      }
      return [];
    }

    return allWords.slice(0, args.limit);
  },
});

// --- Content backfill (scripts/regenerate-words.ts) ---------------------
// Internal: callable only with deploy credentials via `npx convex run`.

// Rewrites content in place so word ids, and the vault saves and review
// history that point at them, are kept.
export const setContent = internalMutation({
  args: {
    updates: v.array(
      v.object({
        id: v.id("words"),
        meaning: v.string(),
        trigger: v.string(),
        examples: v.array(v.string()),
      }),
    ),
  },
  handler: async (ctx, { updates }) => {
    let patched = 0;
    for (const { id, meaning, trigger, examples } of updates) {
      if (!(await ctx.db.get(id))) continue;
      await ctx.db.patch(id, { meaning, trigger, examples });
      patched++;
    }
    return patched;
  },
});
