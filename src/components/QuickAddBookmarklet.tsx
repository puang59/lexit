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
    <div className="flex flex-col items-center gap-2 text-center text-xs font-sans text-zinc-500 leading-relaxed">
      <p>
        Tip: drag{" "}
        <a
          ref={linkRef}
          href="/add-word"
          onClick={(e) => e.preventDefault()}
          className="mx-1 inline-block border border-dashed border-zinc-400 rounded-md px-2.5 py-1 text-zinc-700 dark:text-zinc-300 cursor-grab"
          title="Drag me to your bookmarks bar"
        >
          + Add to Lexit
        </a>{" "}
        to your bookmarks bar.
      </p>
      <p>Then select a word on any page and click it to add it here.</p>
    </div>
  );
}
