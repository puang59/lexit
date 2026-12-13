"use client";

import {
  SignedIn,
  SignedOut,
  SignInButton,
  SignUpButton,
  UserButton,
} from "@clerk/nextjs";
import { LayoutDashboard } from "lucide-react";
import HelpDialog from "@/components/HelpDialog";
import NavBar, { MobileTabBar } from "@/components/NavBar";
import SmoothFadeLayout from "@/components/SmoothFadePageTransition";
import { Button } from "@/components/ui/button";

/**
 * Full-height page frame: header on top, the page fills the rest of the
 * viewport. Pages lay out their own panels and scroll inside them.
 */
export default function PageShell({
  children,
  width = "wide",
}: {
  children: React.ReactNode;
  width?: "wide" | "narrow";
}) {
  const max = width === "wide" ? "max-w-6xl" : "max-w-3xl";
  return (
    <SmoothFadeLayout className="h-full">
      <main className="viz-root h-full flex flex-col text-zinc-900 dark:text-zinc-200">
        <header
          className={`shrink-0 flex items-center gap-2 sm:gap-3 h-14 w-full ${max} mx-auto px-5 sm:px-6`}
        >
          <NavBar />
          <SignedOut>
            <SignInButton>
              <Button variant="outline" size="sm" className="dark:text-white">
                Sign In
              </Button>
            </SignInButton>
            <SignUpButton>
              <Button size="sm" className="hidden sm:inline-flex">
                Sign Up
              </Button>
            </SignUpButton>
          </SignedOut>
          <SignedIn>
            <UserButton>
              <UserButton.MenuItems>
                <UserButton.Link
                  label="Dashboard"
                  labelIcon={<LayoutDashboard size={14} />}
                  href="/dashboard"
                />
              </UserButton.MenuItems>
            </UserButton>
          </SignedIn>
        </header>
        <div
          className={`flex-1 min-h-0 w-full ${max} mx-auto px-4 sm:px-6 pb-4 md:pb-3`}
        >
          {children}
        </div>
        <MobileTabBar />
        <HelpDialog />
      </main>
    </SmoothFadeLayout>
  );
}

/** A bordered surface used for every panel. */
export const panel =
  "rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950";
