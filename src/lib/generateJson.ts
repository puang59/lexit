import { generateText, type LanguageModel } from "ai";
import type { z } from "zod";

/** The first complete {...} in the text, ignoring any prose or fences around it. */
function firstJsonObject(text: string) {
  const start = text.indexOf("{");
  if (start < 0) throw new Error("The model returned no JSON");
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  throw new Error("The model returned incomplete JSON");
}

// JSON is asked for in the prompt and parsed here rather than through the
// SDK's structured output, which not every provider supports (DeepInfra
// ignores it; some models then reply in prose or wrap the JSON in fences).
export async function generateJson<T>(
  model: LanguageModel,
  schema: z.ZodType<T>,
  prompt: string,
  shape: string,
): Promise<T> {
  const { text } = await generateText({
    model,
    prompt: `${prompt}\n\nReply with JSON only, no other text, in exactly this shape:\n${shape}`,
  });
  return schema.parse(JSON.parse(firstJsonObject(text)));
}
