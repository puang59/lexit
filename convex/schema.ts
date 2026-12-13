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
  })
    .index("by_word", ["word"])
    .index("by_owner", ["owner"]),
  metadata: defineTable({
    word_count: v.number(),
  }),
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
    .index("by_user_word", ["userId", "wordId"]),
  // Number of reviews a user did on a given local day (YYYY-MM-DD).
  reviewLogs: defineTable({
    userId: v.string(),
    day: v.string(),
    count: v.number(),
  }).index("by_user_day", ["userId", "day"]),
});
