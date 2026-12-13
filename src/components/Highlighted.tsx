import { escapeRegExp } from "@/lib/study";

/** Renders text with every form of `word` (word, words, worded...) in bold. */
export default function Highlighted({
  text,
  word,
}: {
  text: string;
  word: string;
}) {
  if (!word) return <>{text}</>;
  const regex = new RegExp(`(\\b${escapeRegExp(word)}\\w*)`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
          <strong
            key={i}
            className="font-semibold text-zinc-950 dark:text-white"
          >
            {part}
          </strong>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a string
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}
