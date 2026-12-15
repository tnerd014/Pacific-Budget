import { create } from "zustand";
import { persist } from "zustand/middleware";
import { generateUUID } from "./uuid";

export interface Workspace {
  id: string;
  name: string;
}

export interface TrashedWorkspace extends Workspace {
  deletedAt: string; // ISO timestamp
  expiresAt: string; // ISO timestamp (30 days)
}

interface WorkspaceState {
  workspaces: Workspace[];
  trashedWorkspaces: TrashedWorkspace[];
  activeId: string | null;
  isPro: boolean;
  proLicenseKey: string | null;
  addWorkspace: (name: string, isDefault?: boolean) => string;
  ensureWorkspace: (name: string) => { id: string; isNew: boolean };
  setActive: (id: string) => void;
  deleteWorkspace: (id: string) => void;
  restoreWorkspace: (id: string) => void;
  purgeTrashedWorkspace: (id: string) => void;
  renameWorkspace: (id: string, name: string) => void;
  setIsPro: (val: boolean, key?: string | null) => void;
  getWorkspace: (id: string) => Workspace | undefined;
}

export const useWorkspaces = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      workspaces: [{ id: "v1", name: "Default Workspace" }],
      trashedWorkspaces: [],
      activeId: "v1",
      isPro: false,
      proLicenseKey: null,

      addWorkspace: (name: string, isDefault = false) => {
        const id = isDefault ? "v1" : generateUUID();
        set((state) => {
          if (state.workspaces.some(w => w.name.toLowerCase() === name.toLowerCase())) {
            throw new Error(`A workspace with the name "${name}" already exists.`);
          }
          return {
            workspaces: [...state.workspaces, { id, name }],
            activeId: id,
          };
        });
        return id;
      },

      ensureWorkspace: (name: string) => {
        const existing = get().workspaces.find((w) => w.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          return { id: existing.id, isNew: false };
        }
        const wsList = get().workspaces;
        if (wsList.length === 1 && wsList[0].id === "v1" && wsList[0].name.toLowerCase() === "default workspace") {
          try {
            const rawDefault = typeof window !== "undefined" ? localStorage.getItem("pacific-budget-v1") : null;
            const parsed = rawDefault ? JSON.parse(rawDefault) : null;
            const txCount = parsed?.state?.transactions?.length ?? 0;
            const budgetCount = Object.keys(parsed?.state?.monthlyBudgets ?? {}).length;
            if (txCount === 0 && budgetCount === 0) {
              set({
                workspaces: [{ id: "v1", name }],
                activeId: "v1",
              });
              return { id: "v1", isNew: true };
            }
          } catch {}
        }
        const id = generateUUID();
        set((state) => ({
          workspaces: [...state.workspaces, { id, name }],
        }));
        return { id, isNew: true };
      },

      setActive: (id: string) => {
        set({ activeId: id });
      },

      renameWorkspace: (id: string, name: string) => {
        set((state) => {
          if (state.workspaces.some(w => w.id !== id && w.name.toLowerCase() === name.toLowerCase())) {
            throw new Error(`A workspace with the name "${name}" already exists.`);
          }
          return {
            workspaces: state.workspaces.map((w) => (w.id === id ? { ...w, name } : w)),
          };
        });
      },

      deleteWorkspace: (id: string) => {
        set((state) => {
          const target = state.workspaces.find((w) => w.id === id);
          const newWorkspaces = state.workspaces.filter((w) => w.id !== id);
          const now = new Date();
          const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
          const nextTrash = [
            ...(state.trashedWorkspaces || []).filter((t) => new Date(t.expiresAt).getTime() > now.getTime()),
            ...(target ? [{ ...target, deletedAt: now.toISOString(), expiresAt: expires.toISOString() }] : []),
          ];
          if (newWorkspaces.length === 0) {
            return {
              workspaces: [{ id: "v1", name: "Default Workspace" }],
              trashedWorkspaces: nextTrash,
              activeId: "v1",
            };
          }
          const nextActiveId = state.activeId === id ? newWorkspaces[0].id : state.activeId;
          return {
            workspaces: newWorkspaces,
            trashedWorkspaces: nextTrash,
            activeId: nextActiveId,
          };
        });
      },

      restoreWorkspace: (id: string) => {
        set((state) => {
          const item = (state.trashedWorkspaces || []).find((t) => t.id === id);
          if (!item) return state;
          return {
            workspaces: [...state.workspaces, { id: item.id, name: item.name }],
            trashedWorkspaces: (state.trashedWorkspaces || []).filter((t) => t.id !== id),
            activeId: item.id,
          };
        });
      },

      purgeTrashedWorkspace: (id: string) => {
        try {
          if (typeof window !== "undefined") {
            localStorage.removeItem(`pacific-budget-${id}`);
          }
        } catch {
          // ignore storage cleanup errors
        }
        set((state) => ({
          trashedWorkspaces: (state.trashedWorkspaces || []).filter((t) => t.id !== id),
        }));
      },

      setIsPro: (val: boolean, key: string | null = null) => {
        set((state) => ({ 
          isPro: val,
          proLicenseKey: key !== null ? key : state.proLicenseKey 
        }));
      },
      
      getWorkspace: (id: string) => {
        return get().workspaces.find((w) => w.id === id);
      },
    }),
    {
      name: "pacific-workspaces", // Persist via localStorage natively
    }
  )
);
