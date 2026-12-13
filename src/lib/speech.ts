import toast from "react-hot-toast";

/** Pronounce a word with the browser's built-in speech synthesis. */
export function speak(
  text: string,
  handlers: { onStart?: () => void; onEnd?: () => void } = {},
) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    toast.error("Speech synthesis not supported in your browser");
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.onstart = () => handlers.onStart?.();
  utterance.onend = () => handlers.onEnd?.();
  utterance.onerror = (event) => {
    // "interrupted"/"canceled" happen when another word is spoken — not errors.
    if (event.error !== "interrupted" && event.error !== "canceled") {
      toast.error(event.error);
    }
    handlers.onEnd?.();
  };
  window.speechSynthesis.speak(utterance);
}
