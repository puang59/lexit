"use client";

import { useUser } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronsLeft,
  LoaderPinwheel,
  RefreshCcwIcon,
  Volume2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import Highlighted from "@/components/Highlighted";
import PageShell, { panel } from "@/components/PageShell";
import QuickAddBookmarklet from "@/components/QuickAddBookmarklet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WordDetail from "@/components/WordDetail";
import { useSavedWordIds } from "@/hooks/useSavedWordIds";
import { speak } from "@/lib/speech";
import { api } from "../../../convex/_generated/api";
import { greetings } from "../consts";

const POS_NAMES: Record<string, string> = {
  n: "noun",
  v: "verb",
  adj: "adjective",
  adv: "adverb",
};

const notifySuccess = () => toast.success("Word added successfully!");
const notifyError = (message: string) => toast.error(`${message}`);

export default function AddWord() {
  const router = useRouter();
  const wordInputRef = useRef<HTMLInputElement>(null);

  const { user } = useUser();

  const words = useQuery(api.words.getWords) || [];
  const createWord = useMutation(api.words.createWord);
  const updateCount = useMutation(api.words.updateCount);
  const saveWord = useMutation(api.study.saveWord);
  const savedIds = useSavedWordIds(user?.id);
  const [savingToVault, setSavingToVault] = useState(false);
  const [partOfSpeech, setPartOfSpeech] = useState<string[]>([]);

  const [word, setWord] = useState("");
  const [spelling, setSpelling] = useState("");
  const [suggestionExists, setSuggestionExists] = useState(true);
  const [meaning, setMeaning] = useState("");
  const [trigger, setTrigger] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  // The word the meaning/trigger/examples on screen were generated for.
  const [generatedFor, setGeneratedFor] = useState("");
  const [derivations, setDerivations] = useState<string[]>([]);

  const [debouncedWord, setDebouncedWord] = useState(word);
  const [AIDebouncedWord, setAIDebouncedWord] = useState(word);

  const [meaningExists, setMeaningExists] = useState(false);
  const [meaningLoading, setMeaningLoading] = useState(false);
  const [triggerLoading, setTriggerLoading] = useState(false);
  const [examplesLoading, setExamplesLoading] = useState(false);
  const [greeting, setGreeting] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const random = greetings[Math.floor(Math.random() * greetings.length)];
    setGreeting(random);

    // Quick-add: /add-word?word=serendipity (used by the bookmarklet).
    const prefill = new URLSearchParams(window.location.search)
      .get("word")
      ?.trim()
      .split(/\s+/)[0]
      ?.replace(/[^A-Za-z'-]/g, "");
    if (prefill) setWord(prefill.slice(0, 50));
    wordInputRef.current?.focus();
  }, []);

  useEffect(() => {
    setDerivations([]);
    setPartOfSpeech([]);
    setMeaning("");
    setTrigger("");
    setExamples([]);
    setGeneratedFor("");
    setMeaningLoading(false);
    setTriggerLoading(false);
    setExamplesLoading(false);

    const convexSearch = setTimeout(() => {
      setDebouncedWord(word);
    }, 500);

    const aiSearch = setTimeout(() => {
      setAIDebouncedWord(word);
    }, 2000);

    return () => {
      clearTimeout(convexSearch), clearTimeout(aiSearch);
    };
  }, [word]);

  const spellCheck = async (
    currentWord: string,
    signal: AbortSignal,
  ): Promise<string | null> => {
    setSpelling("");
    setSuggestionExists(true);

    try {
      const res = await fetch("/api/spell-check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ word: currentWord }),
        signal,
      });

      if (res.status === 429) {
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      }

      if (!res.ok) {
        throw new Error("Failed to check spelling");
      }

      const data = await res.json();

      // nspell says it's correct
      if (data.status === "correct") {
        return "correct";
      }

      // nspell says incorrect but has suggestions
      if (data.suggestions?.length > 0) {
        setSpelling(data.suggestions[0]);
        return null;
      }

      // nspell couldn't find a suggestion → LLM fallback

      const llmRes = await fetch("/api/llm-spell-check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ word: currentWord }),
        signal,
      });

      if (llmRes.status === 429) {
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      }

      if (!llmRes.ok) {
        throw new Error("Failed to check spelling with LLM");
      }

      const llmData = await llmRes.json();

      // LLM confirms it's a legitimate word
      if (llmData.isValid) {
        setSuggestionExists(true);
        return "correct";
      }

      // LLM found a correction
      if (llmData.correctedWord) {
        setSpelling(llmData.correctedWord);
        setSuggestionExists(true);
        return null;
      }

      setSuggestionExists(false);
      return null;
    } catch (error) {
      if ((error as Error).name === "AbortError") return null;
      notifyError((error as Error).message);
      return null;
    }
  };

  // The word the add form is showing right now. AI responses for any other
  // word arrive too late and are dropped, so one word's meaning can never be
  // saved under another.
  const wordRef = useRef(word);
  wordRef.current = word;
  const isStale = (requested: string, signal?: AbortSignal) =>
    signal?.aborted || wordRef.current !== requested;

  const postJson = async (
    url: string,
    body: Record<string, unknown>,
    failure: string,
    signal?: AbortSignal,
  ) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (res.status === 429)
      throw new Error(
        "Rate limit exceeded. Please wait a moment before trying again.",
      );
    if (!res.ok) throw new Error(failure);
    return res.json();
  };

  // Meaning, trigger and examples come from one call so they share a sense.
  const fetchEntry = async (currentWord: string, signal?: AbortSignal) => {
    setMeaningLoading(true);
    setTriggerLoading(true);
    setExamplesLoading(true);
    try {
      const data = await postJson(
        "/api/generate-entry",
        { word: currentWord },
        "Failed to generate the meaning",
        signal,
      );
      if (isStale(currentWord, signal)) return;
      setMeaning(data.meaning);
      setTrigger(data.trigger);
      setExamples(data.examples);
      setGeneratedFor(currentWord);
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      if (!isStale(currentWord, signal)) notifyError((error as Error).message);
    } finally {
      if (!isStale(currentWord, signal)) {
        setMeaningLoading(false);
        setTriggerLoading(false);
        setExamplesLoading(false);
      }
    }
  };

  // Single-field regeneration keeps the meaning that's on screen.
  const fetchField = async (
    field: "trigger" | "examples",
    currentWord: string,
  ) => {
    const setLoading =
      field === "trigger" ? setTriggerLoading : setExamplesLoading;
    setLoading(true);
    try {
      const data = await postJson(
        `/api/generate-${field}`,
        { word: currentWord, meaning },
        `Failed to generate ${field}`,
      );
      if (isStale(currentWord)) return;
      if (field === "trigger") setTrigger(data.trigger);
      else setExamples(data.examples);
    } catch (error) {
      if (!isStale(currentWord)) notifyError((error as Error).message);
    } finally {
      if (!isStale(currentWord)) setLoading(false);
    }
  };

  const fetchDerivation = async (currentWord: string) => {
    try {
      const res = await fetch(
        `https://api.datamuse.com/words?sp=${encodeURIComponent(currentWord.slice(0, 6))}*&md=p&max=100`,
      );
      if (!res.ok) throw new Error("Failed to fetch derivations");
      const data = await res.json();

      const base = currentWord.toLowerCase();
      const baseRoot = base.slice(0, 5);

      // keep only clean derivations
      const derivations = data.filter((w: { word: string }) => {
        const wLower = w.word.toLowerCase();

        const valid =
          wLower.startsWith(baseRoot) && // same root
          !wLower.includes(" ") && // ignore phrases
          wLower !== base && // not the same word
          !/[^a-zA-Z]/.test(wLower) && // remove words with weird chars
          (wLower.includes("ly") ||
            wLower.includes("ness") ||
            wLower.includes("est") ||
            wLower.includes("ate") ||
            wLower.includes("acy") ||
            wLower.includes("ous")); // common derivational suffixes

        return valid;
      });

      setDerivations(derivations.map((w: { word: string }) => w.word));
    } catch (error) {
      notifyError((error as Error).message);
    }
  };

  const fetchPartOfSpeech = async (currentWord: string) => {
    try {
      const res = await fetch(
        `https://api.datamuse.com/words?sp=${encodeURIComponent(currentWord)}&md=p&max=1`,
      );
      if (!res.ok) return;
      const data = await res.json();
      const entry = data?.[0];
      if (!entry || entry.word?.toLowerCase() !== currentWord.toLowerCase())
        return;
      const names = (entry.tags ?? [])
        .map((t: string) => POS_NAMES[t])
        .filter(Boolean)
        .slice(0, 2);
      setPartOfSpeech(names);
    } catch {
      // Part of speech is a nice-to-have; ignore lookup failures.
    }
  };

  useEffect(() => {
    if (!AIDebouncedWord || meaningExists) return;

    const controller = new AbortController();
    const signal = controller.signal;

    const run = async () => {
      const status = await spellCheck(AIDebouncedWord, signal);
      if (status !== "correct" || signal.aborted) return;

      await Promise.all([
        fetchDerivation(AIDebouncedWord),
        fetchPartOfSpeech(AIDebouncedWord),
        fetchEntry(AIDebouncedWord, signal),
      ]);
    };

    run();

    return () => controller.abort();
  }, [AIDebouncedWord, meaningExists]);

  const existingWords = words.map((w) => w.word.toLowerCase());
  const alreadyExists = existingWords.includes(word.toLowerCase());

  useEffect(() => {
    if (!word.trim() || !alreadyExists) {
      setMeaningExists(false);
    } else if (alreadyExists) {
      setMeaningExists(true);
    }
  }, [alreadyExists]);

  const getWord = useQuery(
    api.words.getWordByName,
    debouncedWord ? { word: debouncedWord } : "skip",
  );

  const isNumeric = (n: string) => {
    return !isNaN(parseFloat(n)) && isFinite(Number(n));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isNumeric(word.charAt(0)))
      return notifyError("We dont support that yet!");
    if (!word.trim()) return notifyError("Word cannot be empty");
    if (word.includes(" ")) return notifyError("Word cannot contain spaces");
    if (alreadyExists)
      return notifyError(
        "This word is already in Lexit. Save it to your vault below.",
      );
    if (
      generatedFor !== word ||
      meaning.trim().length === 0 ||
      examples.length === 0
    )
      return notifyError(
        "Sit Tight while AI generates the meaning and examples!",
      );

    const capitalizedWord = word.charAt(0).toUpperCase() + word.slice(1);

    setIsSubmitting(true);

    try {
      await createWord({
        owner: user?.id || "anonymous",
        word: capitalizedWord,
        meaning: meaning,
        trigger: trigger,
        examples: examples,
        derivation: derivations,
        partOfSpeech,
      });
      await updateCount();

      notifySuccess();

      setWord("");
      setDebouncedWord("");
      setAIDebouncedWord("");
      setMeaningExists(false);
    } catch (error) {
      notifyError((error as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        wordInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        ) {
          e.target.blur();
        }
        return;
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        wordInputRef.current?.focus();
      } else if (e.key === "b") {
        router.push("/");
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [router]);

  const handleRegenerateMeaning = async (type: string) => {
    // A new meaning may pick a different sense, so trigger and examples are
    // regenerated with it.
    try {
      if (type === "Meaning") await fetchEntry(AIDebouncedWord);
      else if (!meaning) return;
      else if (type === "Trigger") await fetchField("trigger", AIDebouncedWord);
      else await fetchField("examples", AIDebouncedWord);
    } catch (err) {
      notifyError((err as Error).message);
    }
  };

  const existingWord =
    alreadyExists && getWord && getWord.word.length > 0 ? getWord : null;
  const ownsExisting = !!user && existingWord?.owner === user.id;
  const existingInVault =
    !!existingWord && (ownsExisting || savedIds.has(existingWord._id));

  const handleSaveToVault = async () => {
    if (!existingWord) return;
    if (!user) return notifyError("Sign in to save words to your vault");
    setSavingToVault(true);
    try {
      await saveWord({ userId: user.id, wordId: existingWord._id });
      toast.success(`Saved "${existingWord.word}" to your vault`);
    } catch (error) {
      notifyError((error as Error).message);
    } finally {
      setSavingToVault(false);
    }
  };

  const handleExchange = () => {
    setWord(spelling);
    setSpelling("");
  };

  const typedWord = word.trim();
  const waitingForAI =
    !!typedWord && !alreadyExists && AIDebouncedWord !== word;
  const hasPreview =
    meaning.length > 0 ||
    examples.length > 0 ||
    trigger.length > 0 ||
    meaningLoading ||
    examplesLoading ||
    triggerLoading;
  const canSubmit =
    !!typedWord &&
    !alreadyExists &&
    generatedFor === word &&
    !!meaning.trim() &&
    examples.length > 0;

  return (
    <PageShell>
      <div className="h-full flex flex-col gap-4 overflow-y-auto no-scrollbar md:grid md:grid-cols-[minmax(300px,380px)_1fr] md:auto-rows-[minmax(0,1fr)] md:overflow-hidden">
        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className={`${panel} shrink-0 md:shrink flex flex-col md:min-h-[320px]`}
        >
          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto p-5 md:p-6 flex flex-col gap-4">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="self-start flex items-center gap-1 text-sm font-sans text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              <ChevronsLeft size={14} /> Back
              <kbd className="hidden md:inline text-[11px] opacity-60">b</kbd>
            </button>
            <h1 className="text-3xl leading-tight">{greeting}</h1>

            <div className="relative">
              <Input
                ref={wordInputRef}
                type="text"
                name="word"
                placeholder="Enter a new word"
                autoComplete="off"
                value={word}
                onChange={(e) => {
                  setWord(e.target.value);
                }}
                onKeyDown={(e) => {
                  // Tab accepts the spelling suggestion.
                  if (e.key === "Tab" && !e.shiftKey && spelling) {
                    e.preventDefault();
                    handleExchange();
                  }
                }}
                className="h-12 md:h-11 text-lg pr-12 md:pr-20"
              />
              {typedWord && (
                <button
                  type="button"
                  onClick={() => speak(typedWord)}
                  aria-label={`Pronounce ${typedWord}`}
                  title="Pronounce"
                  className="absolute right-2 md:right-10 top-1/2 -translate-y-1/2 p-2 md:p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <Volume2 size={16} />
                </button>
              )}
              <kbd className="hidden md:block absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[11px] font-sans text-zinc-400">
                ⌘K
              </kbd>
            </div>

            {partOfSpeech.length > 0 && !alreadyExists && (
              <p className="-mt-2 text-sm italic text-zinc-500">
                {partOfSpeech.join(", ")}
              </p>
            )}

            {!suggestionExists && (
              <p className="text-sm text-zinc-500">
                We couldn't recognise that word. Check the spelling or try
                another one.
              </p>
            )}

            {spelling && (
              <p className="text-sm text-zinc-500">
                Did you mean{" "}
                <button
                  type="button"
                  onClick={handleExchange}
                  className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-zinc-900 dark:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  {spelling}
                </button>
                ?{" "}
                <span className="text-xs font-sans text-zinc-400">
                  <kbd className="px-1 rounded border border-zinc-200 dark:border-zinc-700">
                    Tab
                  </kbd>{" "}
                  to use it
                </span>
              </p>
            )}

            {derivations.length > 0 && !alreadyExists && (
              <div>
                <p className={sectionLabel}>Word forms</p>
                <div className="flex flex-wrap gap-1.5">
                  {derivations.slice(0, 6).map((d) => (
                    <span
                      key={d}
                      className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-sm"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 p-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-3">
            <Button
              type="submit"
              disabled={isSubmitting || alreadyExists}
              className="w-full h-11 md:h-10 cursor-pointer text-base"
            >
              {isSubmitting
                ? "Adding..."
                : alreadyExists
                  ? "Already in Lexit"
                  : canSubmit
                    ? "Add word"
                    : typedWord
                      ? "Waiting for the details..."
                      : "Add word"}
            </Button>
            {!typedWord && (
              <div className="hidden md:block">
                <QuickAddBookmarklet />
              </div>
            )}
          </div>
        </form>

        {/* Preview */}
        <section
          className={`${panel} shrink-0 md:shrink min-h-[240px] md:min-h-[320px] md:overflow-y-auto px-5 py-6 sm:p-10`}
        >
          {!isSubmitting && existingWord ? (
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center gap-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 px-4 py-3 text-sm">
                <span className="text-zinc-600 dark:text-zinc-400">
                  {ownsExisting
                    ? "You've already added this word."
                    : "Someone already added this word."}
                </span>
                {existingInVault ? (
                  <span className="flex items-center gap-1 text-green-600">
                    <BookmarkCheck size={16} /> In your vault
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveToVault}
                    disabled={savingToVault}
                    className="cursor-pointer"
                  >
                    <BookmarkPlus size={16} />
                    Add to my vault
                  </Button>
                )}
              </div>
              <WordDetail
                word={existingWord}
                currentUserId={user?.id}
                saved={savedIds.has(existingWord._id)}
              />
            </div>
          ) : typedWord && (hasPreview || waitingForAI) ? (
            <div className="flex flex-col gap-7">
              <div>
                <h2 className="text-4xl sm:text-5xl tracking-tight break-words">
                  {typedWord.charAt(0).toUpperCase() + typedWord.slice(1)}
                </h2>
                {waitingForAI && (
                  <p className="mt-2 text-sm font-sans text-zinc-400">
                    Generating details when you stop typing...
                  </p>
                )}
              </div>

              <PreviewSection
                title="Meaning"
                loading={meaningLoading}
                pending={waitingForAI}
                onRegenerate={() => handleRegenerateMeaning("Meaning")}
              >
                {meaning && <p className="text-2xl leading-snug">{meaning}</p>}
              </PreviewSection>

              <PreviewSection
                title="In a sentence"
                loading={examplesLoading}
                pending={waitingForAI}
                onRegenerate={() => handleRegenerateMeaning("Example")}
              >
                {examples.length > 0 && (
                  <ul className="flex flex-col gap-3">
                    {examples.map((ex) => (
                      <li
                        key={ex}
                        className="text-lg leading-relaxed text-zinc-600 dark:text-zinc-400 border-l-2 border-zinc-200 dark:border-zinc-800 pl-4"
                      >
                        <Highlighted text={ex} word={typedWord} />
                      </li>
                    ))}
                  </ul>
                )}
              </PreviewSection>

              <PreviewSection
                title="Memory trigger"
                loading={triggerLoading}
                pending={waitingForAI}
                onRegenerate={() => handleRegenerateMeaning("Trigger")}
              >
                {trigger && (
                  <p className="text-lg italic text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900 rounded-lg px-4 py-3">
                    {trigger}
                  </p>
                )}
              </PreviewSection>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-zinc-500">
              <p className="text-2xl text-zinc-800 dark:text-zinc-200">
                {!typedWord
                  ? "Your word will appear here"
                  : spelling || !suggestionExists
                    ? "Check the spelling on the left"
                    : "Checking the word..."}
              </p>
              {!typedWord && (
                <p className="max-w-sm">
                  Type a word on the left. Lexit writes a simple meaning,
                  example sentences and a memory trigger for it.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}

const sectionLabel =
  "text-[11px] font-sans font-medium uppercase tracking-wider text-zinc-400 mb-2";

function PreviewSection({
  title,
  loading,
  onRegenerate,
  pending,
  children,
}: {
  title: string;
  loading: boolean;
  onRegenerate?: () => void;
  /** Generation hasn't started yet (still debouncing / spell-checking). */
  pending?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <p className={`${sectionLabel} mb-0`}>
          {title}
          <span className="ml-2 normal-case tracking-normal">
            · AI generated
          </span>
        </p>
        {onRegenerate && (
          <button
            type="button"
            onClick={onRegenerate}
            disabled={loading || pending}
            title="Regenerate"
            aria-label={`Regenerate ${title.toLowerCase()}`}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCcwIcon
              size={15}
              className={loading ? "animate-spin" : ""}
            />
          </button>
        )}
      </div>
      {children ? (
        children
      ) : loading || pending ? (
        <div className="flex items-center gap-2 text-zinc-400">
          <LoaderPinwheel size={16} className="animate-spin" />
          Generating...
        </div>
      ) : (
        <p className="text-zinc-400">
          Couldn't generate this — try the regenerate button.
        </p>
      )}
    </section>
  );
}
