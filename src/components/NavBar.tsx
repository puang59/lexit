import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Toggle from "./Toggle";

const LINKS = [
  { href: "/", label: "Home", key: "h" },
  { href: "/flashcard", label: "Flashcards", key: "f" },
  { href: "/vault", label: "Vault", key: "v" },
  { href: "/stats", label: "Stats", key: "t" },
  { href: "/story", label: "Story", key: "s" },
  { href: "/contributors", label: "Contributors", key: "c" },
];

export default function NavBar() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      // Only trigger if no input/textarea is focused
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const link = LINKS.find((l) => l.key === e.key);
      if (link) router.push(link.href);
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [router]);

  return (
    <nav className="flex-1 min-w-0 flex items-center justify-between gap-2">
      <div className="flex items-center overflow-x-auto no-scrollbar whitespace-nowrap gap-0.5">
        {LINKS.map(({ href, label, key }) => {
          const active = pathname === href;
          return (
            <button
              key={href}
              type="button"
              onClick={() => router.push(href)}
              className={`group flex items-baseline gap-1 rounded-md px-2.5 py-1 text-[17px] cursor-pointer transition-colors ${
                active
                  ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              }`}
            >
              {label}
              <kbd className="hidden sm:inline text-[11px] font-sans text-zinc-400 group-hover:text-zinc-500">
                {key}
              </kbd>
            </button>
          );
        })}
      </div>
      <div className="flex-shrink-0">
        <Toggle />
      </div>
    </nav>
  );
}
