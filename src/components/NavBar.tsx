import { SignedIn } from "@clerk/nextjs";
import {
  BookOpen,
  House,
  Layers,
  LayoutDashboard,
  Library,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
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

  const iconLink = (active: boolean) =>
    `p-2 rounded-full cursor-pointer transition-colors ${
      active
        ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white"
        : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
    }`;

  return (
    <nav className="flex-1 min-w-0 flex items-center justify-between gap-2">
      {/* Phones: just the brand — sections live in the bottom tab bar. */}
      <Link href="/" className="md:hidden flex items-center gap-2">
        <Image
          src="/logo.png"
          alt=""
          width={28}
          height={28}
          className="dark:invert"
        />
        <span className="text-2xl leading-none">Lexit</span>
      </Link>

      <div className="hidden md:flex items-center overflow-x-auto no-scrollbar whitespace-nowrap gap-0.5">
        {LINKS.map(({ href, label, key }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`group flex items-baseline gap-1 rounded-md px-2.5 py-1 text-[17px] transition-colors ${
                active
                  ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              }`}
            >
              {label}
              <kbd className="text-[11px] font-sans text-zinc-400 group-hover:text-zinc-500">
                {key}
              </kbd>
            </Link>
          );
        })}
      </div>
      <div className="flex-shrink-0 flex items-center gap-1">
        <Link
          href="/contributors"
          aria-label="Contributors"
          className={`md:hidden ${iconLink(pathname === "/contributors")}`}
        >
          <Users size={16} />
        </Link>
        <SignedIn>
          <Link
            href="/dashboard"
            title="Dashboard (d)"
            aria-label="Dashboard"
            className={`hidden md:block ${iconLink(pathname === "/dashboard")}`}
          >
            <LayoutDashboard size={16} />
          </Link>
        </SignedIn>
        <Toggle />
      </div>
    </nav>
  );
}

const TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/flashcard", label: "Cards", icon: Layers },
  { href: "/vault", label: "Vault", icon: Library },
  { href: "/story", label: "Story", icon: BookOpen },
];

/** Bottom navigation for phones. */
export function MobileTabBar() {
  const pathname = usePathname();

  const tab = (
    href: string,
    label: string,
    Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>,
  ) => {
    const active = pathname === href;
    return (
      <Link
        key={href}
        href={href}
        className={`flex-1 flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-sans transition-colors ${
          active
            ? "text-zinc-950 dark:text-white"
            : "text-zinc-400 dark:text-zinc-500"
        }`}
      >
        <Icon size={21} strokeWidth={active ? 2.2 : 1.7} />
        {label}
      </Link>
    );
  };

  return (
    <nav
      className="md:hidden shrink-0 flex border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-black/95"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {TABS.map((t) => tab(t.href, t.label, t.icon))}
      <SignedIn>{tab("/dashboard", "Stats", LayoutDashboard)}</SignedIn>
    </nav>
  );
}
