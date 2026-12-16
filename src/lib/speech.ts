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

// macOS ships joke voices (Albert, Bad News, Bubbles, Whisper, Zarvox, …) as
// local en-US voices. They sort first alphabetically, so a naive "first en-US
// voice" pick lands on one of them and words come out creepy. Never use them.
const NOVELTY_VOICES = new Set(
  [
    "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos",
    "Deranged", "Fred", "Good News", "Hysterical", "Jester", "Junior",
    "Kathy", "Organ", "Pipe Organ", "Princess", "Ralph", "Superstar",
    "Trinoids", "Whisper", "Wobble", "Zarvox", "Grandma", "Grandpa",
    "Eddy", "Flo", "Reed", "Rocko", "Sandy", "Shelley",
  ].map((n) => n.toLowerCase()),
);

// Natural-sounding voices, best first, matched as a substring of the name.
const PREFERRED_VOICES = [
  "Google US English",
  "Microsoft Aria Online",
  "Microsoft Jenny Online",
  "Microsoft Guy Online",
  "Samantha",
  "Alex",
  "Ava",
  "Allison",
  "Susan",
  "Zoe",
  "Tom",
  "Microsoft Zira",
  "Microsoft David",
  "Google UK English Female",
  "Daniel",
  "Karen",
  "Moira",
];

function isNovelty(v: SpeechSynthesisVoice) {
  // Names look like "Albert", "Eddy (English (US))" or "Grandma (English (UK))".
  const base = v.name.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
  return NOVELTY_VOICES.has(base);
}

function isEnglish(v: SpeechSynthesisVoice) {
  return v.lang.replace("_", "-").toLowerCase().startsWith("en");
}

function englishVoice() {
  if (voices.length === 0) loadVoices();
  const english = voices.filter((v) => isEnglish(v) && !isNovelty(v));
  for (const name of PREFERRED_VOICES) {
    const match = english.find((v) => v.name.includes(name));
    if (match) return match;
  }
  const us = (v: SpeechSynthesisVoice) =>
    v.lang.replace("_", "-").toLowerCase() === "en-us";
  return (
    english.find((v) => v.default) ??
    english.find((v) => us(v) && v.localService) ??
    english.find(us) ??
    english[0] ??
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
