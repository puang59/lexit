import { create } from "zustand";

interface HelpState {
  showHelp: boolean;
  setShowHelp: (value: boolean) => void;
}

export const useHelp = create<HelpState>((set) => ({
  showHelp: false,
  setShowHelp: (value: boolean) => set({ showHelp: value }),
}));
interface PendingDeletes {
  words: Set<string>;
  add: (word: string) => void;
  remove: (word: string) => void;
}

/** Words whose deletion is waiting out the undo window (hidden meanwhile). */
export const usePendingDeletes = create<PendingDeletes>((set) => ({
  words: new Set(),
  add: (word) => set((s) => ({ words: new Set(s.words).add(word) })),
  remove: (word) =>
    set((s) => {
      const words = new Set(s.words);
      words.delete(word);
      return { words };
    }),
}));
