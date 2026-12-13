import { SignedIn } from "@clerk/nextjs";
import { LayoutDashboard } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Toggle from "./Toggle";

const LINKS = [
  { href: "/", label: "Home", key: "h" },
  { href: "/flashcard", label: "Flashcards", key: "f" },
  { href: "/vault", label: "Vault", key: "v" },
  { href: "/story", label: "Story", key: "s" },
  { href: "/contributors", label: "Contributors", key: "c" },
];

/** Shortcut-only routes that live outside the main links. */
const EXTRA_KEYS: Record<string, string> = { d: "/dashboard" };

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
      const href =
        LINKS.find((l) => l.key === e.key)?.href ?? EXTRA_KEYS[e.key];
      if (href) router.push(href);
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
      <div className="flex-shrink-0 flex items-center gap-1">
        <SignedIn>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            title="Dashboard (d)"
            aria-label="Dashboard"
            className={`p-2 rounded-full cursor-pointer transition-colors ${
              pathname === "/dashboard"
                ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
            }`}
          >
            <LayoutDashboard size={16} />
          </button>
        </SignedIn>
        <Toggle />
      </div>
    </nav>
  );
}
