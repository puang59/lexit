import { groq } from "@ai-sdk/groq";
import { generateText } from "ai";
import { MODEL } from "@/app/consts";
import { rateLimit } from "@/utility/RatelimitSetup";

const MAX_WORDS = 6;
const MAX_ATTEMPTS = 2;
const WORD_RE = /^[A-Za-z][A-Za-z'-]{0,39}$/;

function stem(word: string) {
  return word.toLowerCase().slice(0, Math.max(4, word.length - 2));
}

/** Words the story failed to use (allowing inflections like -ed/-s/-ly). */
function missingWords(story: string, words: string[]) {
  const text = story.toLowerCase();
  return words.filter((w) => !text.includes(stem(w)));
}

function storyPrompt(words: string[]) {
  return `
    Write a short, vivid, everyday story (90–130 words).

    It MUST contain each of these exact words: ${words.join(", ")}.
    Do not replace any of them with a synonym. Use each one once.

    Rules:
    - the context around each word should make its meaning easy to guess
    - plain modern English, no fairy tales, no moral at the end
    - you may change tense or make a word plural, nothing else
    - no title, no markdown, no lists

    Output only the story.
  `;
}

export async function POST(request: Request) {
  let words: string[];
  try {
    const body = await request.json();
    words = Array.isArray(body?.words) ? body.words : [];
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  words = [...new Set(words.filter((w) => typeof w === "string"))]
    .map((w) => w.trim())
    .filter((w) => WORD_RE.test(w))
    .slice(0, MAX_WORDS);
  if (words.length === 0) {
    return new Response("Bad Request", { status: 400 });
  }

  const ip =
    request.headers.get("x-forwarded-for") ||
    request.headers.get("cf-connecting-ip") ||
    "unknown";

  try {
    const { success, reset } = await rateLimit.limit(ip);
    if (!success) {
      return Response.json(
        { error: "Rate limit exceeded. Please try again later.", reset },
        { status: 429 },
      );
    }

    // Models sometimes swap a word for a synonym; retry once and keep the
    // attempt that used the most words.
    let best = { story: "", missing: words };
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { text } = await generateText({
        model: groq(MODEL),
        prompt: storyPrompt(words),
      });
      const story = text.trim();
      const missing = missingWords(story, words);
      if (!best.story || missing.length < best.missing.length) {
        best = { story, missing };
      }
      if (missing.length === 0) break;
    }

    return Response.json({ story: best.story, words, missing: best.missing });
  } catch (err) {
    console.error("Error in generate-story route:", err);
    return new Response("Failed to generate story", { status: 500 });
  }
}
