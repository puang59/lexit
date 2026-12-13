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
import QuickAddBookmarklet from "@/components/QuickAddBookmarklet";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WordCard from "@/components/WordCard";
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
  }, []);

  useEffect(() => {
    setDerivations([]);
    setPartOfSpeech([]);
    setMeaning("");
    setTrigger("");
    setExamples([]);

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

  const fetchMeaning = async (currentWord: string) => {
    try {
      setMeaningLoading(true);
      const res = await fetch("/api/generate-meaning", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ word: currentWord }),
      });

      if (res.status === 429)
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      if (!res.ok) throw new Error("Failed to generate meaning");
      const data = await res.json();
      setMeaning(data.definition);
    } catch (error) {
      notifyError((error as Error).message);
    } finally {
      setMeaningLoading(false);
    }
  };

  const fetchTrigger = async (currentWord: string) => {
    try {
      setTriggerLoading(true);
      const res = await fetch("/api/generate-trigger", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ word: currentWord }),
      });

      if (res.status === 429)
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      if (!res.ok) throw new Error("Failed to generate trigger.");
      const data = await res.json();
      setTrigger(data.trigger);
    } catch (error) {
      notifyError((error as Error).message);
    } finally {
      setTriggerLoading(false);
    }
  };

  const fetchExamples = async (currentWord: string) => {
    try {
      setExamplesLoading(true);
      const res = await fetch("/api/generate-examples", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ word: currentWord }),
      });

      if (res.status === 429)
        throw new Error(
          "Rate limit exceeded. Please wait a moment before trying again.",
        );
      if (!res.ok) throw new Error("Failed to generate examples");
      const data = await res.json();
      setExamples(data.examples);
    } catch (error) {
      notifyError((error as Error).message);
    } finally {
      setExamplesLoading(false);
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
        fetchMeaning(AIDebouncedWord),
        fetchTrigger(AIDebouncedWord),
        fetchExamples(AIDebouncedWord),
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
    if (meaning.trim().length === 0 || examples.length === 0)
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
    try {
      if (type === "Meaning") await fetchMeaning(AIDebouncedWord);
      else if (type === "Trigger") await fetchTrigger(AIDebouncedWord);
      else await fetchExamples(AIDebouncedWord);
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

  return (
    <SmoothFadeLayout>
      <main className="flex flex-col items-center justify-center text-black h-screen overflow-hidden dark:text-gray-300">
        <div className="w-full max-w-3xl mx-auto px-6">
          <Button
            variant="outline"
            className="mb-10 cursor-pointer"
            onClick={() => router.push("/")}
          >
            <ChevronsLeft size={16} />
            Back [b]
          </Button>
        </div>
        <div className="w-full max-w-3xl mx-auto px-6">
          <h1 className="text-3xl">{greeting}</h1>
          <form className="mt-1" onSubmit={handleSubmit}>
            <div className="relative mt-5">
              <Input
                ref={wordInputRef}
                type="text"
                name="word"
                placeholder="Enter new word"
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
              />
              {word.trim() && (
                <button
                  type="button"
                  onClick={() => speak(word.trim())}
                  aria-label={`Pronounce ${word.trim()}`}
                  title="Pronounce"
                  className="absolute right-12 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-black dark:hover:text-white cursor-pointer"
                >
                  <Volume2 size={16} />
                </button>
              )}
              <kbd className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none bg-gray-100 text-gray-500 text-xs px-1.5 py-0.5 rounded border">
                ⌘K
              </kbd>
            </div>

            {partOfSpeech.length > 0 && !alreadyExists && (
              <p className="mt-2 text-sm italic text-gray-500">
                {partOfSpeech.join(", ")}
              </p>
            )}

            {!suggestionExists && (
              <p className="mt-2 text-sm text-gray-500">
                Please check the spelling or try a different word.
              </p>
            )}

            {spelling && (
              <p className="mt-2 text-sm text-gray-500">
                Did you mean{" "}
                <button
                  type="button"
                  onClick={handleExchange}
                  className="bg-slate-200 rounded-sm transition duration-150 hover:bg-slate-300 px-2 py-0.5 text-gray-700 font-medium cursor-pointer"
                >
                  {spelling}
                </button>{" "}
                ?{" "}
                <span className="text-xs text-gray-400">
                  press <kbd className="px-1 rounded border">Tab</kbd> to use it
                </span>
              </p>
            )}

            {derivations.length > 0 && (
              <section>
                <div className="mt-5">
                  <label className="block font-medium text-sm text-gray-700 dark:text-gray-400">
                    Word Forms:{" "}
                    <span className="ml-2">
                      {derivations.slice(0, 5).map((d) => (
                        <span
                          key={d}
                          className="mr-1 bg-slate-200 rounded-sm px-2 py-0.5 text-gray-700 font-medium"
                        >
                          {d}
                        </span>
                      ))}
                    </span>
                  </label>
                </div>
              </section>
            )}

            {meaning.length > 0 && (
              <section>
                <div className="mt-5 flex items-center justify-between">
                  <label className="block font-medium text-sm text-gray-700 dark:text-gray-400">
                    Definition (generated by AI)
                  </label>
                  <Button
                    type="button"
                    className="bg-opacity-0 rounded-md cursor-pointer hover:bg-white transition duration-350 text-gray-500 hover:text-gray-700"
                    onClick={() => handleRegenerateMeaning("Meaning")}
                  >
                    <RefreshCcwIcon
                      size={18}
                      className={meaningLoading ? "animate-spin" : ""}
                    />
                  </Button>
                </div>
                <div className="border-dashed border-2 rounded-md px-3 py-2 bg-white dark:bg-black text-sm flex-1">
                  <span>{meaning}</span>
                </div>
              </section>
            )}
            {meaningLoading && (
              <div className="flex items-center mt-5 text-gray-500">
                <LoaderPinwheel className="animate-spin mr-2" color="#6a7282" />
                <p>Generating definition...</p>
              </div>
            )}

            {examples.length > 0 && (
              <section>
                <div className="flex items-center justify-between mt-5">
                  <label className="block font-medium text-sm text-gray-700 dark:text-gray-400">
                    Example Sentences (generated by AI)
                  </label>
                  <Button
                    type="button"
                    className="bg-opacity-0 rounded-md cursor-pointer hover:bg-white transition duration-350 text-gray-500 hover:text-gray-700"
                    onClick={() => handleRegenerateMeaning("Example")}
                  >
                    <RefreshCcwIcon
                      size={18}
                      className={examplesLoading ? "animate-spin" : ""}
                    />
                  </Button>
                </div>

                <div className="space-y-2">
                  {examples.map((example, index) => {
                    const regex = new RegExp(`\\b${word}\\w*`, "gi");
                    const parts = example.split(regex);
                    const matches = example.match(regex) || [];

                    return (
                      <div
                        key={index}
                        className="border-dashed border-2 rounded-md px-3 py-2 bg-white dark:bg-black text-sm flex-1"
                      >
                        {parts.map((part, partIndex) => (
                          <span key={partIndex}>
                            {part}
                            {matches[partIndex] && (
                              <strong>{matches[partIndex]}</strong>
                            )}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {examplesLoading && (
              <div className="flex items-center mt-5 text-gray-500">
                <LoaderPinwheel className="animate-spin mr-2" color="#6a7282" />
                <p>Generating example sentences...</p>
              </div>
            )}

            {trigger.length > 0 && (
              <section>
                <div className="mt-5 flex items-center justify-between">
                  <label className="block font-medium text-sm text-gray-700 dark:text-gray-400">
                    Trigger (generated by AI)
                  </label>
                  <Button
                    type="button"
                    className="bg-opacity-0 rounded-md cursor-pointer hover:bg-white transition duration-350 text-gray-500 hover:text-gray-700"
                    onClick={() => handleRegenerateMeaning("Trigger")}
                  >
                    <RefreshCcwIcon
                      size={18}
                      className={meaningLoading ? "animate-spin" : ""}
                    />
                  </Button>
                </div>
                <div className="border-dashed border-2 rounded-md px-3 py-2 bg-white dark:bg-black text-sm flex-1">
                  <span>{trigger}</span>
                </div>
              </section>
            )}
            {triggerLoading && (
              <div className="flex items-center mt-5 text-gray-500">
                <LoaderPinwheel className="animate-spin mr-2" color="#6a7282" />
                <p>Generating trigger...</p>
              </div>
            )}

            <Button type="submit" className="mt-5 w-full cursor-pointer">
              Add Word
            </Button>
          </form>
        </div>
        {!isSubmitting && existingWord && (
          <div className="flex flex-col mt-5 justify-center items-center w-full max-w-3xl mx-auto">
            <div className="flex items-center gap-3 mb-3 text-sm text-gray-600 dark:text-gray-400">
              <span>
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
            <WordCard
              word={existingWord.word}
              meaning={existingWord.meaning}
              trigger={existingWord.trigger}
              examples={existingWord.examples || []}
              derivations={existingWord.derivation || []}
              currentUserId={user?.id}
              ownerId={existingWord.owner}
              partOfSpeech={existingWord.partOfSpeech}
            />
          </div>
        )}
        {!word.trim() && <QuickAddBookmarklet />}
      </main>
    </SmoothFadeLayout>
  );
}
