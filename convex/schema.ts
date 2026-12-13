import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  words: defineTable({
    owner: v.optional(v.string()),
    word: v.string(),
    meaning: v.string(),
    trigger: v.string(),
    examples: v.array(v.string()),
    derivation: v.optional(v.array(v.string())),
    partOfSpeech: v.optional(v.array(v.string())),
  })
    .index("by_word", ["word"])
    .index("by_owner", ["owner"]),
  metadata: defineTable({
    word_count: v.number(),
  }),
  // Words other people added that a user saved to their own vault.
  savedWords: defineTable({
    userId: v.string(),
    wordId: v.id("words"),
  })
    .index("by_user", ["userId"])
    .index("by_user_word", ["userId", "wordId"])
    .index("by_word", ["wordId"]),
  // Per-user spaced-repetition state for a word.
  reviews: defineTable({
    userId: v.string(),
    wordId: v.id("words"),
    ease: v.number(),
    interval: v.number(),
    reps: v.number(),
    lapses: v.number(),
    dueAt: v.number(),
    lastReviewedAt: v.number(),
    firstReviewedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_word", ["userId", "wordId"])
    .index("by_word", ["wordId"]),
  // Number of reviews a user did on a given local day (YYYY-MM-DD).
  reviewLogs: defineTable({
    userId: v.string(),
    day: v.string(),
    count: v.number(),
    // Per-rating counts (added later; missing on older logs).
    forgot: v.optional(v.number()),
    hard: v.optional(v.number()),
    good: v.optional(v.number()),
  }).index("by_user_day", ["userId", "day"]),
});
