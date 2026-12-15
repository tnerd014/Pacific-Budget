import { create } from "zustand";

interface SearchStore {
  query: string;
  open: boolean;
  selectedIndex: number;
  setQuery: (q: string) => void;
  setOpen: (open: boolean) => void;
  setSelectedIndex: (idx: number | ((prev: number) => number)) => void;
}

export const useSearchStore = create<SearchStore>((set) => ({
  query: "",
  open: false,
  selectedIndex: 0,
  setQuery: (query) => set({ query, selectedIndex: 0, open: true }),
  setOpen: (open) => set({ open }),
  setSelectedIndex: (idx) =>
    set((state) => ({
      selectedIndex: typeof idx === "function" ? idx(state.selectedIndex) : idx,
    })),
}));
