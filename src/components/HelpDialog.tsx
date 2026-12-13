import { useHelp } from "@/store/states";

const SECTIONS: { title: string; rows: { label: string; keys: string[] }[] }[] =
  [
    {
      title: "General",
      rows: [
        { label: "Focus search", keys: ["⌘K", "/"] },
        { label: "Clear search", keys: ["Esc"] },
        { label: "Add new word", keys: ["+", "A"] },
        { label: "Scroll through words", keys: ["J", "K"] },
        { label: "Show this help", keys: ["Shift + ?"] },
      ],
    },
    {
      title: "Go to",
      rows: [
        { label: "Home", keys: ["H"] },
        { label: "Flashcards", keys: ["F"] },
        { label: "Vault", keys: ["V"] },
        { label: "Dashboard", keys: ["D"] },
        { label: "Story mode", keys: ["S"] },
        { label: "Contributors", keys: ["C"] },
      ],
    },
    {
      title: "Flashcards",
      rows: [
        { label: "Reveal next section", keys: ["Space", "Enter"] },
        { label: "Forgot / Hard / Got it", keys: ["1", "2", "3"] },
        { label: "Accept suggested rating", keys: ["Enter"] },
      ],
    },
    {
      title: "Add word & story",
      rows: [
        { label: "Use spelling suggestion", keys: ["Tab"] },
        { label: "New story / show meanings", keys: ["N", "M"] },
      ],
    },
  ];

const kbd =
  "bg-gray-100 text-gray-600 text-xs px-2 py-1 rounded border dark:bg-zinc-800 dark:text-gray-300 dark:border-zinc-700";

export default function HelpDialog() {
  const showHelp = useHelp((state) => state.showHelp);
  const setShowHelp = useHelp((state) => state.setShowHelp);

  if (!showHelp) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <button
        type="button"
        aria-label="Close help dialog"
        className="absolute inset-0 cursor-default"
        onClick={() => setShowHelp(false)}
      />
      <div className="relative bg-white dark:bg-zinc-900 dark:text-gray-200 rounded-lg p-6 max-w-md w-full mx-4 shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">Keyboard Shortcuts</h3>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="text-gray-400 hover:text-gray-600"
            aria-label="Close help dialog"
          >
            ✕
          </button>
        </div>
        <div className="space-y-5 text-sm">
          {SECTIONS.map((section) => (
            <div key={section.title} className="space-y-2">
              <h4 className="text-xs uppercase tracking-wide text-gray-500">
                {section.title}
              </h4>
              {section.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex justify-between items-center"
                >
                  <span>{row.label}</span>
                  <div className="flex gap-1">
                    {row.keys.map((k) => (
                      <kbd key={k} className={kbd}>
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4 pt-3 border-t dark:border-zinc-700 text-xs text-gray-500 text-center">
          Press <kbd className={kbd}>Esc</kbd> or click outside to close
        </div>
      </div>
    </div>
  );
}
