import { cardModel } from "@/lib/ai";
import { generateExamples } from "@/lib/wordEntry";
import { limitCards } from "@/utility/RatelimitSetup";

// Regenerates just the examples, for the meaning already shown, so it can't
// drift to a different sense of the word.
export async function POST(request: Request) {
  try {
    const { word, meaning } = await request.json();
    if (
      typeof word !== "string" ||
      !word.trim() ||
      typeof meaning !== "string" ||
      !meaning.trim()
    )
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

    const examples = await generateExamples(
      cardModel(),
      word.trim(),
      meaning.trim(),
    );

    return new Response(JSON.stringify({ examples }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
}
