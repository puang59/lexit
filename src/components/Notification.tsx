"use client";
import { useEffect, useState } from "react";

export default function Notification() {
  const [isVisible, setIsVisible] = useState(false);
  const notification =
    "🎉 New: spaced-repetition flashcards, story mode & save any word to your vault!";

  useEffect(() => {
    const notificationClosed = localStorage.getItem("notificationClosed");
    const storedNotification = localStorage.getItem("notification");

    if (notificationClosed !== "true" || storedNotification !== notification) {
      setIsVisible(true);
      localStorage.setItem("notification", notification);
      localStorage.setItem("notificationClosed", "false");
    }
  }, []);

  const handleClose = () => {
    localStorage.setItem("notificationClosed", "true");
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div className="relative shrink-0 bg-zinc-100 dark:bg-zinc-900 px-10 py-1 text-center">
      <p className="text-sm text-zinc-700 dark:text-zinc-300 italic">
        {notification}
      </p>
      <button
        type="button"
        onClick={handleClose}
        aria-label="Dismiss"
        className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
}
