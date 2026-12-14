import { cardModel } from "@/lib/ai";
import { generateEntry } from "@/lib/wordEntry";
import { limitCards } from "@/utility/RatelimitSetup";

// Meaning, trigger and examples in one call, so they all describe the same
// sense of the word.
export async function POST(request: Request) {
  try {
    const { word } = await request.json();
    if (typeof word !== "string" || !word.trim())
      return new Response("Bad Request", { status: 400 });

    const ip =
      request.headers.get("x-forwarded-for") ||
      request.headers.get("cf-connecting-ip") ||
      "unknown";

    const { success, reset } = await limitCards(ip);

    if (!success) {
      return new Response(
        JSON.stringify({
          error: "Rate limit exceeded. Please try again later.",
          reset,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      );
    }

    const entry = await generateEntry(cardModel(), word.trim());

    return new Response(JSON.stringify(entry), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
}
