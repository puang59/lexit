import toast from "react-hot-toast";

// Keep a reference to the active utterance: some mobile browsers garbage
// collect it mid-speech, which silently drops the audio and its events.
let current: SpeechSynthesisUtterance | null = null;
let voices: SpeechSynthesisVoice[] = [];

function loadVoices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  voices = window.speechSynthesis.getVoices();
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  loadVoices();
  // Voices load asynchronously on Chrome/Android and iOS.
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
}

function englishVoice() {
  if (voices.length === 0) loadVoices();
  return (
    voices.find((v) => v.lang === "en-US" && v.localService) ??
    voices.find((v) => v.lang === "en-US") ??
    voices.find((v) => v.lang.replace("_", "-").startsWith("en")) ??
    null
  );
}

/** Pronounce a word with the browser's built-in speech synthesis. */
export function speak(
  text: string,
  handlers: { onStart?: () => void; onEnd?: () => void } = {},
) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    toast.error("Speech synthesis not supported in your browser");
    return;
  }
  const synth = window.speechSynthesis;

  const utterance = new SpeechSynthesisUtterance(text);
  const voice = englishVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? "en-US";
  utterance.onstart = () => handlers.onStart?.();
  utterance.onend = () => {
    if (current === utterance) current = null;
    handlers.onEnd?.();
  };
  utterance.onerror = (event) => {
    if (current === utterance) current = null;
    // "interrupted"/"canceled" happen when another word is spoken — not errors.
    if (event.error !== "interrupted" && event.error !== "canceled") {
      toast.error(`Couldn't play audio (${event.error})`);
    }
    handlers.onEnd?.();
  };
  current = utterance;

  // Calling cancel() right before speak() makes Chrome on Android (and some
  // iOS versions) drop the new utterance, so only cancel when something is
  // actually playing. speak() itself must stay synchronous with the tap,
  // otherwise iOS refuses to start audio.
  if (synth.speaking || synth.pending) synth.cancel();
  if (synth.paused) synth.resume();
  synth.speak(utterance);
}
