"use client";

import { useEffect, useRef } from "react";

/**
 * A draggable bookmarklet: select a word on any page, click it, and Lexit
 * opens with that word ready to add.
 */
export default function QuickAddBookmarklet() {
  const linkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    // React refuses javascript: URLs in props, so set the href directly.
    const origin = window.location.origin;
    const code = `(()=>{const s=String(window.getSelection()).trim().split(/\\s+/)[0]||prompt('Word to add to Lexit:');if(s)window.open('${origin}/add-word?word='+encodeURIComponent(s));})()`;
    linkRef.current?.setAttribute("href", `javascript:${code}`);
  }, []);

  return (
    <p className="mt-8 mb-16 text-xs text-gray-500 text-center px-6">
      Tip: drag{" "}
      <a
        ref={linkRef}
        href="/add-word"
        onClick={(e) => e.preventDefault()}
        className="inline-block border border-dashed border-gray-400 rounded-sm px-2 py-0.5 text-gray-700 dark:text-gray-300 cursor-grab"
        title="Drag me to your bookmarks bar"
      >
        + Add to Lexit
      </a>{" "}
      to your bookmarks bar. Select a word on any page and click it to add it
      here.
    </p>
  );
}
