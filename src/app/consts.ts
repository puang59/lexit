// DeepInfra model ids, per job (see src/lib/ai.ts).
export const MODELS = {
  // Word cards: meaning, trigger, examples. Quality matters most here.
  card: "anthropic/claude-sonnet-5-5",
  story: "deepseek-ai/DeepSeek-V3.2",
  // A yes/no check, so the cheapest capable model.
  spellCheck: "openai/gpt-oss-120b",
} as const;

export const greetings = [
  "Discovered a new word? Let's define it!",
  "Found a word no one knows? Add it here!",
  "Help us grow the dictionary! Submit your word.",
  "Got a rare word? Share its meaning!",
  "What did you come across?",
];
