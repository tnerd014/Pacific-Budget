import { useSyncExternalStore, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Device } from "@capacitor/device";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TRANSFER_CATEGORIES,
  DEFAULT_ADVANCE_CATEGORIES,
  DEFAULT_REIMBURSEMENT_CATEGORIES,
} from "./budget-defaults";
import type { DateDisplayFormat } from "./date-format";
export type { DateDisplayFormat };
import { useWorkspaces } from "./workspace-store";
import { generateUUID } from "./uuid";
import { detectBrowserLanguage } from "./i18n";
import {
  DEFAULT_GOAL_GUARDRAILS,
  type FinancialGoal,
  type GoalGuardrails,
} from "./goal-guardrails";
export type { FinancialGoal, GoalGuardrails, GoalContribution } from "./goal-guardrails";

export type TxType = "income" | "expense" | "transfer" | "advance" | "reimbursement";
export type AiMode = "off" | "local" | "hybrid" | "always";
export type ColorTheme =
  | "ocean"
  | "crimson"
  | "amber"
  | "violet"
  | "rose"
  | "slate"
  | "emerald"
  | "indigo"
  | "stripe-violet"
  | "wise-lime"
  | "revolut-blue"
  | "terminal-amber"
  | "obsidian"
  | "navy"
  | "material-sage"
  | "sand-mocha"
  | "oxblood-shell"
  | "espresso-celadon";
export type VatValue = boolean | "no" | "yes" | "add" | "reverse";

export function parseVatMode(vat: VatValue | undefined): "no" | "yes" | "add" | "reverse" {
  if (!vat || (vat as unknown) === "no" || (vat as unknown) === false) return "no";
  if (vat === "yes") return "yes";
  if (vat === "reverse") return "reverse";
  return "add"; // "add" or true (inclusive)
}

export function getVatDetails(amount: number, vat: VatValue | undefined, vatRate: number) {
  const mode = parseVatMode(vat);
  if (mode === "no") {
    return {
      hasVat: false,
      vatMode: "no" as const,
      baseAmount: amount,
      vatAmount: 0,
      totalAmount: amount,
      isReverseCharge: false,
    };
  }
  if (mode === "yes") {
    // Exclusive VAT: VAT is added on top of amount
    const vatAmount = amount * vatRate;
    return {
      hasVat: true,
      vatMode: "yes" as const,
      baseAmount: amount,
      vatAmount,
      totalAmount: amount + vatAmount,
      isReverseCharge: false,
    };
  }
  if (mode === "reverse") {
    // Reverse Charge / Self-Tax: buyer self-assesses VAT on foreign/untaxed expense
    const vatAmount = amount * vatRate;
    return {
      hasVat: true,
      vatMode: "reverse" as const,
      baseAmount: amount,
      vatAmount,
      totalAmount: amount,
      isReverseCharge: true,
    };
  }
  // mode === "add" (Inclusive VAT)
  const baseAmount = amount / (1 + vatRate);
  const vatAmount = amount - baseAmount;
  return {
    hasVat: true,
    vatMode: "add" as const,
    baseAmount,
    vatAmount,
    totalAmount: amount,
    isReverseCharge: false,
  };
}

export interface TransactionSplit {
  category: string;
  subCategory?: string;
  amount: number;
  notes?: string;
}

export interface Transaction {
  id: string;
  type: TxType;
  date: string; // YYYY-MM-DD
  name: string;
  category: string;
  amount: number;
  notes?: string;
  vat?: VatValue;
  /** Which bank/source this was imported from (e.g. "GTBank") */
  source?: string;
  /** The destination bank/source for transfer transactions */
  destinationSource?: string;
  /** ISO timestamp of when the import happened */
  importedAt?: string;
  /** For income transactions, tracks which expense transactions paid for this VAT */
  vatAllocations?: { expenseId: string; amount: number }[];
  /** Explicit flag: whether this transaction is a VAT remittance / settlement */
  isVatRemittance?: boolean;
  /** The settlement period this VAT payment was made for (e.g. "2026-07") */
  vatSettlementPeriod?: string;
  /** Optional subcategory for granular tracking (e.g. "Fuel" under "Transport") */
  subCategory?: string;
  /** Split transaction details if split across categories */
  splits?: TransactionSplit[];
}

export interface MonthBudget {
  income: number;
  expense: number;
}

export interface BudgetState {
  currency: string;
  vatRate: number; // e.g. 0.075
  monthlyIncomeBudget: number;
  monthlyExpenseBudget: number;
  /** Per-month overrides keyed by "YYYY-MM". Falls back to global defaults when absent. */
  monthlyBudgets: Record<string, MonthBudget>;
  incomeCategories: string[];
  expenseCategories: string[];
  transferCategories: string[];
  advanceCategories: string[];
  reimbursementCategories: string[];
  /** Categories that are VAT-applicable, keyed as `${type}:${category}` */
  vatCategories: Record<string, boolean>;
  /** Transaction types for which VAT is enabled (e.g. { income: true, expense: false }) */
  vatEnabledTypes: Record<string, boolean>;
  transactions: Transaction[];
  cloud: CloudConfig;
  /** List of saved AI API keys */
  aiKeys: AiKey[];
  /** AI provider API key (stored locally, never sent to our servers) */
  aiApiKey: string;
  /** Dedicated x.ai / Grok API key */
  grokApiKey: string;
  /** Preferred AI provider */
  aiProvider: "auto" | "openai" | "gemini" | "anthropic" | "grok" | "groq" | "ollama" | "webllm";
  /** Controls whether AI-assisted parsing is used for receipt capture. */
  aiReceiptMode: AiMode;
  /** Controls whether AI-assisted parsing is used for statement imports. */
  aiStatementMode: AiMode;
  /** Controls whether the conversational AI Financial Assistant is enabled */
  aiAssistantEnabled: boolean;
  /** Controls whether the AI Financial Assistant has write privileges to add/edit/delete data */
  aiWritePermissionEnabled: boolean;
  /** Controls whether local predictive analytics (forecasting) is enabled */
  aiPredictiveEnabled: boolean;
  /** Preferred AI Voice Output style / voice choice */
  aiVoicePreference: string;
  /** Whether AI voice output (TTS) is enabled — persisted across sessions */
  aiVoiceOutputEnabled: boolean;
  /** Voice synthesis engine mode: 'cloud-ai' (OpenAI Studio HD) or 'device' (Local OS/WebSpeech) */
  aiVoiceEngine: "cloud-ai" | "device";
  /** Cloud AI voice persona (official OpenAI ChatGPT voices) */
  aiCloudVoice: "nova" | "alloy" | "echo" | "fable" | "onyx" | "shimmer" | "ash" | "coral" | "sage";
  aiConfig: {
    apiKey: string;
    provider: AiProvider;
  };
  appLockPin: string | null;
  biometricsEnabled: boolean;
  hidePageHeadings: boolean;
  /** Whether to hide explanatory helper texts across settings tabs for a minimalist layout */
  hideSettingsDescriptions: boolean;
  /** Whether the Dashboard Focus Mode is active (default false) */
  dashboardFocusMode: boolean;
  /** Pinned essential widgets when Focus Mode is active */
  dashboardPinnedWidgets: string[];
  /** Whether subcategory tagging is enabled (opt-in, default false) */
  enableSubcategories: boolean;
  /** Subcategories mapped by parent category name */
  subcategories: Record<string, string[]>;
  /** Whether split transactions are enabled (opt-in, default false) */
  enableSplitTransactions: boolean;
  appLanguage: string;
  dateDisplayFormat: DateDisplayFormat;
  theme: "light" | "dark" | "system";
  colorTheme: ColorTheme;
  sources: string[];
  /** Planned/recurring bills to budget against expenses */
  plannedBills: PlannedBill[];
  /** Manual overrides: txId -> billId. Empty string = explicitly unassigned. */
  billAssignments: Record<string, string>;
  /** Financial savings goals & pots with discipline guardrails */
  goals: FinancialGoal[];
  /** Month-end period locks and versioned snapshots keyed by YYYY-MM */
  lockedPeriods: Record<string, PeriodLockRecord>;
  /** Devices that have synced to this cloud file */
  syncDevices: SyncDevice[];
  /** Whether haptic vibration feedback is enabled (opt-in, default off) */
  hapticFeedback: boolean;
}

export interface PeriodSnapshot {
  version: number;
  lockedAt: string;
  note?: string;
  totals: {
    income: number;
    expense: number;
    net: number;
    txCount: number;
  };
}

export interface PeriodLockRecord {
  period: string; // YYYY-MM
  locked: boolean;
  currentVersion: number;
  history: PeriodSnapshot[];
}

export interface CloudConfig {
  googleClientId: string;
  driveFileId: string | null;
  /** ISO timestamp of the last time THIS device pushed data to Drive */
  lastSyncAt: string | null;
  /** ISO timestamp of the Drive file's modifiedTime — set after any connect/check */
  driveModifiedAt: string | null;
  /** Email of the connected Google account */
  connectedEmail: string | null;
  /** Unique ID for this device */
  deviceId: string;
  /** User-friendly name for this device */
  deviceName: string;
  /** Whether auto-backup to Google Drive is enabled */
  autoBackupEnabled?: boolean;
  /** Frequency for auto-backup: "launch" | "1h" | "6h" | "24h" */
  autoBackupFrequency?: "launch" | "1h" | "6h" | "24h";
  /** ISO timestamp of last auto backup execution */
  lastAutoBackupAt?: string | null;
}

export interface SyncDevice {
  id: string;
  name: string;
  lastSyncAt: string;
}

export interface PlannedBill {
  id: string;
  name: string;
  amount: number;
  category: string;
  dueDay?: number;
  source?: string;
  notes?: string;
  autoMatch: boolean;
  active: boolean;
  createdAt: string;
  /** YYYY-MM month format (e.g. "2026-07") this budget item applies to */
  month?: string;
  /** Whether this budget item automatically repeats in subsequent months */
  recurring?: boolean;
  /** Distinguishes fixed recurring bills from flexible category spending caps */
  kind?: "bill" | "budget";
  /** Optional YYYY-MM resume month when paused/snoozed (Moratorium pattern from Payroll Pro) */
  pausedUntil?: string;
  /** Structured reason for pausing this recurring bill */
  pauseReason?: string;
}

export type AiProvider = "openai" | "anthropic" | "gemini" | "grok" | "groq" | "ollama" | "webllm" | "unknown";

export interface AiConfig {
  apiKey: string;
  provider: AiProvider;
}

export interface AiKey {
  id: string;
  label: string;
  key: string;
  provider: AiProvider;
  isDefault: boolean;
  /** The model identifier to use for this key (e.g. "gpt-4o", "grok-3") */
  selectedModel?: string;
}

let STORAGE_KEY = typeof window !== "undefined" ? `pacific-budget-${useWorkspaces.getState().activeId}` : "pacific-budget-v1";

const initialState: BudgetState = {
  currency: "₦",
  vatRate: 0.075,
  monthlyIncomeBudget: 280000,
  monthlyExpenseBudget: 120000,
  monthlyBudgets: {},
  incomeCategories: DEFAULT_INCOME_CATEGORIES,
  expenseCategories: DEFAULT_EXPENSE_CATEGORIES,
  transferCategories: DEFAULT_TRANSFER_CATEGORIES,
  advanceCategories: DEFAULT_ADVANCE_CATEGORIES,
  reimbursementCategories: DEFAULT_REIMBURSEMENT_CATEGORIES,
  vatCategories: {},
  vatEnabledTypes: {},
  transactions: [],
  cloud: { googleClientId: "", driveFileId: null, lastSyncAt: null, driveModifiedAt: null, connectedEmail: null, deviceId: generateUUID(), deviceName: getDefaultDeviceName(), autoBackupEnabled: false, autoBackupFrequency: "launch", lastAutoBackupAt: null },
  aiKeys: [],
  aiApiKey: "",
  grokApiKey: "",
  aiProvider: "auto",
  aiReceiptMode: "hybrid",
  aiStatementMode: "hybrid",
  aiAssistantEnabled: true,
  aiWritePermissionEnabled: false,
  aiPredictiveEnabled: true,
  aiVoicePreference: "sweet-female",
  aiVoiceOutputEnabled: false,
  aiVoiceEngine: "cloud-ai",
  aiCloudVoice: "nova",
  aiConfig: { apiKey: "", provider: "unknown" },
  appLockPin: null,
  biometricsEnabled: false,
  hidePageHeadings: true,
  hideSettingsDescriptions: true,
  dashboardFocusMode: false,
  dashboardPinnedWidgets: ["cashfloat", "statCards", "topTransactions"],
  enableSubcategories: false,
  subcategories: {},
  enableSplitTransactions: false,
  appLanguage: "en-US",
  dateDisplayFormat: "dd/MM/yyyy",
  theme: "system",
  colorTheme: "ocean",
  sources: [],
  plannedBills: [],
  billAssignments: {},
  goals: [],
  lockedPeriods: {},
  syncDevices: [],
  hapticFeedback: false,
};

let state: BudgetState = load();
const listeners = new Set<() => void>();

function parseAndMergeState(raw: string): BudgetState {
  try {
    const parsed = JSON.parse(raw);
    const loaded = { ...initialState, ...parsed };
    // Ensure grokApiKey exists (may not in old saved data)
    if (!loaded.grokApiKey) loaded.grokApiKey = "";
    // We keep aiConfig in sync with the primary key
    if (loaded.grokApiKey) {
      loaded.aiConfig = { apiKey: loaded.grokApiKey, provider: detectProv(loaded.grokApiKey) };
    } else if (loaded.aiApiKey) {
      loaded.aiConfig = { apiKey: loaded.aiApiKey, provider: detectProv(loaded.aiApiKey) };
    }
    // Merge new default categories so existing users get them automatically.
    // We add any default that isn't already in the saved list (preserving custom ones) and sort alphabetically by default.
    const sortCat = (arr: string[]) =>
      [...arr].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
    const mergeDefaults = (saved: string[], defaults: string[]) => {
      const set = new Set(saved);
      return sortCat([...saved, ...defaults.filter((d) => !set.has(d))]);
    };
    loaded.incomeCategories = mergeDefaults(loaded.incomeCategories ?? [], DEFAULT_INCOME_CATEGORIES);
    loaded.expenseCategories = mergeDefaults(loaded.expenseCategories ?? [], DEFAULT_EXPENSE_CATEGORIES);
    loaded.transferCategories = mergeDefaults(loaded.transferCategories ?? [], DEFAULT_TRANSFER_CATEGORIES);
    loaded.advanceCategories = mergeDefaults(loaded.advanceCategories ?? [], DEFAULT_ADVANCE_CATEGORIES);
    loaded.reimbursementCategories = mergeDefaults(loaded.reimbursementCategories ?? [], DEFAULT_REIMBURSEMENT_CATEGORIES);
    if (!loaded.sources) loaded.sources = [];
    if (!loaded.vatCategories) {
      loaded.vatCategories = {};
    }
    if (!loaded.vatEnabledTypes) {
      loaded.vatEnabledTypes = {};
    }
    if (!loaded.aiKeys) loaded.aiKeys = [];
    if (!loaded.plannedBills) loaded.plannedBills = [];
    if (!loaded.billAssignments) loaded.billAssignments = {};
    if (!Array.isArray(loaded.goals)) loaded.goals = [];
    if (!loaded.lockedPeriods || typeof loaded.lockedPeriods !== "object") loaded.lockedPeriods = {};
    if (!loaded.syncDevices) loaded.syncDevices = [];
    if (loaded.hapticFeedback === undefined) {
      loaded.hapticFeedback =
        typeof window !== "undefined" &&
        typeof (window as any).Capacitor !== "undefined" &&
        Boolean((window as any).Capacitor?.isNativePlatform?.());
    }
    if (!loaded.cloud.deviceId) {
      loaded.cloud.deviceId = generateUUID();
      loaded.cloud.deviceName = getDefaultDeviceName();
    }
    if (!loaded.aiReceiptMode) loaded.aiReceiptMode = (loaded.aiMode as AiMode | undefined) ?? "hybrid";
    if (!loaded.aiStatementMode) loaded.aiStatementMode = (loaded.aiMode as AiMode | undefined) ?? "hybrid";
    if (loaded.aiAssistantEnabled === undefined) loaded.aiAssistantEnabled = true;
    if (loaded.aiWritePermissionEnabled === undefined) loaded.aiWritePermissionEnabled = false;
    if (loaded.aiPredictiveEnabled === undefined) loaded.aiPredictiveEnabled = true;
    if (loaded.hidePageHeadings === undefined) loaded.hidePageHeadings = true;
    if (loaded.hideSettingsDescriptions === undefined) loaded.hideSettingsDescriptions = true;
    if (loaded.dashboardFocusMode === undefined) loaded.dashboardFocusMode = false;
    if (!Array.isArray(loaded.dashboardPinnedWidgets) || loaded.dashboardPinnedWidgets.length === 0) {
      loaded.dashboardPinnedWidgets = ["cashfloat", "statCards", "topTransactions"];
    }
    if (loaded.enableSubcategories === undefined) loaded.enableSubcategories = false;
    if (!loaded.subcategories || typeof loaded.subcategories !== "object") loaded.subcategories = {};
    if (loaded.enableSplitTransactions === undefined) loaded.enableSplitTransactions = false;
    if (!loaded.appLanguage) loaded.appLanguage = detectBrowserLanguage();

    // Migrate old aiApiKey / grokApiKey to aiKeys if aiKeys is empty
    if (loaded.aiKeys.length === 0) {
      if (loaded.grokApiKey) {
        loaded.aiKeys.push({
          id: generateUUID(),
          label: "x.ai Grok",
          key: loaded.grokApiKey,
          provider: detectProv(loaded.grokApiKey),
          isDefault: true
        });
      } else if (loaded.aiApiKey) {
        loaded.aiKeys.push({
          id: generateUUID(),
          label: "AI Key",
          key: loaded.aiApiKey,
          provider: detectProv(loaded.aiApiKey),
          isDefault: true
        });
      }
    }

    // Keep aiConfig pointing to the default aiKey
    const defaultKey = loaded.aiKeys.find((k: any) => k.isDefault) || loaded.aiKeys[0];
    if (defaultKey) {
      loaded.aiConfig = { apiKey: defaultKey.key, provider: defaultKey.provider };
      // Also update legacy keys for backward compatibility for now
      if (defaultKey.provider === "grok") {
        loaded.grokApiKey = defaultKey.key;
      } else {
        loaded.aiApiKey = defaultKey.key;
      }
    }

    return loaded;
  } catch {
    return initialState;
  }
}

function load(): BudgetState {
  if (typeof window === "undefined") return initialState;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return initialState;
  return parseAndMergeState(raw);
}

function detectProv(key: string): AiProvider {
  const k = key.trim();
  if (k.startsWith("xai-")) return "grok";
  if (k.startsWith("gsk_")) return "groq";
  if (k.startsWith("sk-ant-")) return "anthropic";
  if (k.startsWith("AIza")) return "gemini";
  if (k.startsWith("sk-")) return "openai";
  return "unknown";
}

function getDefaultDeviceName() {
  if (typeof window === "undefined") return "My Device";
  const ua = navigator.userAgent;
  let os = "Unknown OS";
  if (ua.indexOf("Win") !== -1) os = "Windows PC";
  else if (ua.indexOf("Mac") !== -1) os = "Mac";
  else if (ua.indexOf("Android") !== -1) os = "Android";
  else if (ua.indexOf("like Mac") !== -1) os = "iOS Device";
  else if (ua.indexOf("Linux") !== -1) os = "Linux";
  
  let browser = "Browser";
  if (ua.indexOf("Edg") !== -1) browser = "Edge";
  else if (ua.indexOf("Chrome") !== -1) browser = "Chrome";
  else if (ua.indexOf("Firefox") !== -1) browser = "Firefox";
  else if (ua.indexOf("Safari") !== -1) browser = "Safari";
  
  // @ts-ignore
  if (window.electronAPI?.isElectron) {
    // @ts-ignore
    const hostname = window.electronAPI.getHostname?.();
    if (hostname) return hostname;
    return `Desktop App (${os})`;
  }
  
  return `${browser} on ${os}`;
}

function persist() {
  if (typeof window === "undefined") return;
  const json = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Swallow QuotaExceededError (5MB limit) because IDB/File will catch it.
  }
  
  // @ts-ignore
  if (window.electronAPI?.isElectron) {
    // @ts-ignore
    window.electronAPI.writeData(STORAGE_KEY, json).catch(console.error);
  } else {
    import("idb-keyval").then(({ set }) => {
      set(STORAGE_KEY, json).catch(console.error);
    });
  }
}

// Debounced persist — avoids a synchronous JSON.stringify of the entire
// state (including all transactions) on every keystroke/mutation, which
// was the main source of typing lag on Android WebView.
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistPending = false;
const PERSIST_DELAY_MS = 250;

// ── In-memory workspace state cache ──────────────────────────────────
// Stores pre-parsed BudgetState objects keyed by their localStorage storage key.
// Populated by preloadWorkspaces() (called when the workspace dropdown opens)
// and by the workspace-switch path (saves current state before leaving).
// Invalidated on every setState() call so stale data is never served.
//
// Benefit: switching to a pre-loaded workspace is an O(1) reference swap
// instead of a localStorage.getItem + JSON.parse — zero main-thread cost.
const workspaceCache = new Map<string, BudgetState>();

/**
 * Pre-parse and cache the given workspace storage keys from localStorage.
 * Call this when the workspace dropdown opens so that by the time the user
 * clicks a workspace, its data is already in memory and the switch is instant.
 *
 * Each key is parsed in a separate queueMicrotask() call to spread the work
 * across microtask checkpoints without blocking the main thread.
 */
export function preloadWorkspaces(storageKeys: string[]): void {
  for (const key of storageKeys) {
    // Skip: already cached, or it IS the current workspace (live in `state`).
    if (workspaceCache.has(key) || key === STORAGE_KEY) continue;
    queueMicrotask(() => {
      // Re-check inside the microtask in case another switch happened.
      if (workspaceCache.has(key) || key === STORAGE_KEY) return;
      const raw = localStorage.getItem(key);
      if (raw) {
        try {
          workspaceCache.set(key, parseAndMergeState(raw));
        } catch {
          // Ignore parse errors — cache miss is safe, we fall back to load().
        }
      }
    });
  }
}

function schedulePersist() {
  if (typeof window === "undefined") return;
  persistPending = true;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (!persistPending) return;
    persistPending = false;
    try { persist(); } catch { /* swallow quota errors */ }
  }, PERSIST_DELAY_MS);
}

function flushPersist() {
  if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
  if (persistPending) { persistPending = false; try { persist(); } catch {} }
}

if (typeof window !== "undefined") {
  // Flush on tab hide / unload so nothing is lost.
  window.addEventListener("pagehide", flushPersist);
  window.addEventListener("beforeunload", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });

  // Extract hydration logic into a function so it can be called on workspace change
  function hydrateAsync() {
    const currentLocalRaw = (() => {
      try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
    })();

    // @ts-ignore
    if (window.electronAPI?.isElectron) {
      // @ts-ignore
      window.electronAPI.readData(STORAGE_KEY).then((raw: string | null) => {
        if (raw && typeof raw === "string") {
          if (raw === currentLocalRaw) return;
          const fileState = parseAndMergeState(raw);
          if (fileState) {
            state = fileState;
            listeners.forEach((l) => l());
          }
        } else {
          import("idb-keyval").then(({ get }) => {
            get(STORAGE_KEY).then((idbRaw) => {
              if (idbRaw && typeof idbRaw === "string") {
                if (idbRaw !== currentLocalRaw) {
                  const idbState = parseAndMergeState(idbRaw);
                  if (idbState) {
                    state = idbState;
                    listeners.forEach((l) => l());
                  }
                }
                // @ts-ignore
                window.electronAPI.writeData(STORAGE_KEY, idbRaw).catch(console.error);
              }
            });
          });
        }
      }).catch(console.error);
    } else {
      import("idb-keyval").then(({ get }) => {
        get(STORAGE_KEY).then((raw) => {
          if (raw && typeof raw === "string" && raw !== currentLocalRaw) {
            const idbState = parseAndMergeState(raw);
            if (idbState) {
              state = idbState;
              listeners.forEach((l) => l());
            }
          }
        });
      });
    }
  }

  hydrateAsync();

  // ── In-memory workspace state cache ──────────────────────────────────────
  // (Module-level Map declared above; see preloadWorkspaces() export.)

  // Listen to workspace changes.
  // We use setTimeout(0) (a macrotask) so the browser gets a full paint
  // frame to render the dropdown closing animation before the synchronous
  // flushPersist / load work begins on the main thread.
  // Promise.resolve().then() is a microtask — it runs BEFORE the next
  // paint, providing no visual benefit. setTimeout(0) properly yields.
  useWorkspaces.subscribe((workspaceState) => {
    const newKey = `pacific-budget-${workspaceState.activeId}`;
    if (newKey !== STORAGE_KEY) {
      setTimeout(() => {
        // Save current workspace's parsed state in memory so switching back
        // is instant (no localStorage read + JSON.parse on the return trip).
        workspaceCache.set(STORAGE_KEY, state);

        flushPersist(); // Persist any pending edits to the old workspace
        STORAGE_KEY = newKey;

        // Use the in-memory cache if available (pre-loaded while the dropdown
        // was open), otherwise fall back to the synchronous localStorage read.
        const cached = workspaceCache.get(newKey);
        if (cached) {
          state = cached;
          workspaceCache.delete(newKey); // Now the active workspace — evict
        } else {
          state = load();
        }

        listeners.forEach((l) => l()); // Notify UI — instant with cached state
        hydrateAsync(); // Background sync from IDB/File for full fidelity

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("workspace-switched", { detail: { workspaceId: workspaceState.activeId } }));
          window.scrollTo({ top: 0, left: 0, behavior: "instant" });
          if (document.documentElement) document.documentElement.scrollTop = 0;
          if (document.body) document.body.scrollTop = 0;
          const mainEl = document.querySelector("main");
          if (mainEl) mainEl.scrollTop = 0;
        }
      }, 0);
    }
  });
}

function setState(updater: (s: BudgetState) => BudgetState) {
  state = updater(state);
  // Invalidate the cache for the current workspace on every mutation.
  // Prevents stale cached state from being served when switching back
  // after making edits.
  workspaceCache.delete(STORAGE_KEY);
  schedulePersist();
  listeners.forEach((l) => l());
}

export function getBudgetState() {
  return state;
}

function subscribeToBudgetStore(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useBudget<T = BudgetState>(
  selector: (state: BudgetState) => T = (s) => s as unknown as T
): T {
  const [{ getSnapshot, getServerSnapshot }] = useState(() => {
    let lastState: BudgetState | null = null;
    let lastSnapshot: T | null = null;
    return {
      getSnapshot: () => {
        if (lastState !== state) {
          lastSnapshot = selector(state);
          lastState = state;
        }
        return lastSnapshot as T;
      },
      getServerSnapshot: () => selector(initialState),
    };
  });

  return useSyncExternalStore(subscribeToBudgetStore, getSnapshot, getServerSnapshot);
}

function uid() {
  return generateUUID();
}

export const budgetActions = {
  addTransaction(tx: Omit<Transaction, "id">) {
    const id = uid();
    setState((s) => ({ ...s, transactions: [{ ...tx, id }, ...s.transactions] }));
    return id;
  },
  updateTransaction(id: string, patch: Partial<Transaction>) {
    setState((s) => ({
      ...s,
      transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  },
  deleteTransaction(id: string) {
    setState((s) => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }));
  },
  bulkUpdateTransactions(ids: string[], patch: Partial<Transaction>) {
    const idSet = new Set(ids);
    setState((s) => ({
      ...s,
      transactions: s.transactions.map((t) => (idSet.has(t.id) ? { ...t, ...patch } : t)),
    }));
  },
  bulkDeleteTransactions(ids: string[]) {
    const idSet = new Set(ids);
    setState((s) => ({ ...s, transactions: s.transactions.filter((t) => !idSet.has(t.id)) }));
  },
  setBudgets(income: number, expense: number) {
    setState((s) => ({
      ...s,
      monthlyIncomeBudget: income,
      monthlyExpenseBudget: expense,
    }));
  },
  setMonthlyIncomeBudget(income: number) {
    setState((s) => ({ ...s, monthlyIncomeBudget: income }));
  },
  setMonthlyExpenseBudget(expense: number) {
    setState((s) => ({ ...s, monthlyExpenseBudget: expense }));
  },
  /** Set or update budget for a specific month (key = "YYYY-MM") */
  setMonthBudget(yearMonth: string, income: number, expense: number) {
    setState((s) => ({
      ...s,
      monthlyBudgets: {
        ...s.monthlyBudgets,
        [yearMonth]: { income, expense },
      },
    }));
  },
  /** Remove a month-specific budget override, reverting to global default */
  deleteMonthBudget(yearMonth: string) {
    setState((s) => {
      const next = { ...s.monthlyBudgets };
      delete next[yearMonth];
      return { ...s, monthlyBudgets: next };
    });
  },
  setVatRate(rate: number) {
    setState((s) => ({ ...s, vatRate: rate }));
  },
  setCurrency(c: string) {
    setState((s) => ({ ...s, currency: c }));
  },
  setAppLockPin(pin: string | null) {
    setState((s) => ({ ...s, appLockPin: pin }));
  },
  setBiometrics(enabled: boolean) {
    setState((s) => ({ ...s, biometricsEnabled: enabled }));
  },
  copySettingsFrom(source: Partial<BudgetState>) {
    setState((s) => ({
      ...s,
      incomeCategories: source.incomeCategories ? [...source.incomeCategories] : s.incomeCategories,
      expenseCategories: source.expenseCategories ? [...source.expenseCategories] : s.expenseCategories,
      transferCategories: source.transferCategories ? [...source.transferCategories] : s.transferCategories,
      advanceCategories: source.advanceCategories ? [...source.advanceCategories] : s.advanceCategories,
      reimbursementCategories: source.reimbursementCategories ? [...source.reimbursementCategories] : s.reimbursementCategories,
      sources: source.sources ? [...source.sources] : s.sources,
      aiKeys: source.aiKeys ? JSON.parse(JSON.stringify(source.aiKeys)) : s.aiKeys,
      aiApiKey: source.aiApiKey ?? s.aiApiKey,
      grokApiKey: source.grokApiKey ?? s.grokApiKey,
      aiProvider: source.aiProvider ?? s.aiProvider,
      aiConfig: source.aiConfig ? { ...source.aiConfig } : s.aiConfig,
      aiReceiptMode: source.aiReceiptMode ?? s.aiReceiptMode,
      aiStatementMode: source.aiStatementMode ?? s.aiStatementMode,
      aiAssistantEnabled: source.aiAssistantEnabled ?? s.aiAssistantEnabled,
      aiPredictiveEnabled: source.aiPredictiveEnabled ?? s.aiPredictiveEnabled,
      aiVoicePreference: source.aiVoicePreference ?? s.aiVoicePreference,
      currency: source.currency ?? s.currency,
      vatRate: source.vatRate ?? s.vatRate,
      vatCategories: source.vatCategories ? { ...source.vatCategories } : s.vatCategories,
      vatEnabledTypes: source.vatEnabledTypes ? { ...source.vatEnabledTypes } : s.vatEnabledTypes,
      monthlyIncomeBudget: source.monthlyIncomeBudget ?? s.monthlyIncomeBudget,
      monthlyExpenseBudget: source.monthlyExpenseBudget ?? s.monthlyExpenseBudget,
      monthlyBudgets: source.monthlyBudgets ? { ...source.monthlyBudgets } : s.monthlyBudgets,
      plannedBills: source.plannedBills ? [...source.plannedBills] : s.plannedBills,
      billAssignments: source.billAssignments ? { ...source.billAssignments } : s.billAssignments,
      hidePageHeadings: source.hidePageHeadings ?? s.hidePageHeadings,
      hideSettingsDescriptions: source.hideSettingsDescriptions ?? s.hideSettingsDescriptions,
      dashboardFocusMode: source.dashboardFocusMode ?? s.dashboardFocusMode,
      dashboardPinnedWidgets: source.dashboardPinnedWidgets ? [...source.dashboardPinnedWidgets] : s.dashboardPinnedWidgets,
      enableSubcategories: source.enableSubcategories ?? s.enableSubcategories,
      subcategories: source.subcategories ? { ...source.subcategories } : s.subcategories,
      enableSplitTransactions: source.enableSplitTransactions ?? s.enableSplitTransactions,
      dateDisplayFormat: source.dateDisplayFormat ?? s.dateDisplayFormat,
      theme: source.theme ?? s.theme,
      colorTheme: source.colorTheme ?? s.colorTheme,
    }));
  },
  setDashboardFocusMode(enabled: boolean) {
    setState((s) => ({ ...s, dashboardFocusMode: enabled }));
  },
  setDashboardPinnedWidgets(widgets: string[]) {
    setState((s) => ({ ...s, dashboardPinnedWidgets: widgets }));
  },
  setEnableSubcategories(enabled: boolean) {
    setState((s) => ({ ...s, enableSubcategories: enabled }));
  },
  setSubcategories(subcategories: Record<string, string[]>) {
    setState((s) => ({ ...s, subcategories }));
  },
  addSubcategory(parentCategory: string, subCategoryName: string) {
    setState((s) => {
      const existing = s.subcategories?.[parentCategory] || [];
      if (existing.includes(subCategoryName)) return s;
      return {
        ...s,
        subcategories: {
          ...s.subcategories,
          [parentCategory]: [...existing, subCategoryName].sort((a, b) => a.localeCompare(b)),
        },
      };
    });
  },
  removeSubcategory(parentCategory: string, subCategoryName: string) {
    setState((s) => {
      const existing = s.subcategories?.[parentCategory] || [];
      return {
        ...s,
        subcategories: {
          ...s.subcategories,
          [parentCategory]: existing.filter((sc) => sc !== subCategoryName),
        },
      };
    });
  },
  setEnableSplitTransactions(enabled: boolean) {
    setState((s) => ({ ...s, enableSplitTransactions: enabled }));
  },
  setHidePageHeadings(hide: boolean) {
    setState((s) => ({ ...s, hidePageHeadings: hide }));
  },
  setHideSettingsDescriptions(hide: boolean) {
    setState((s) => ({ ...s, hideSettingsDescriptions: hide }));
  },
  setHapticFeedback(enabled: boolean) {
    setState((s) => ({ ...s, hapticFeedback: enabled }));
  },
  setDateDisplayFormat(format: DateDisplayFormat) {
    setState((s) => ({ ...s, dateDisplayFormat: format }));
  },
  setTheme(theme: "light" | "dark" | "system") {
    if (window.electronAPI) {
      window.electronAPI.setTheme(theme);
    }
    setState((s) => ({ ...s, theme }));
  },
  setColorTheme(colorTheme: ColorTheme) {
    setState((s) => ({ ...s, colorTheme }));
  },
  addCategory(type: TxType, name: string) {
    setState((s) => {
      const key = type === "income" ? "incomeCategories" : 
                  type === "expense" ? "expenseCategories" :
                  type === "transfer" ? "transferCategories" :
                  type === "advance" ? "advanceCategories" : "reimbursementCategories";
      if (s[key].includes(name)) return s;
      const sorted = [...s[key], name].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
      return { ...s, [key]: sorted };
    });
  },
  removeCategory(type: TxType, name: string) {
    setState((s) => {
      const key = type === "income" ? "incomeCategories" : 
                  type === "expense" ? "expenseCategories" :
                  type === "transfer" ? "transferCategories" :
                  type === "advance" ? "advanceCategories" : "reimbursementCategories";
      return { 
        ...s, 
        [key]: s[key].filter((c) => c !== name),
        vatCategories: (() => { const v = { ...s.vatCategories }; delete v[`${type}:${name}`]; return v; })(),
        plannedBills: type === "expense"
          ? s.plannedBills.filter((b) => b.category !== name)
          : s.plannedBills
      };
    });
  },
  setCategoryVat(type: TxType, name: string, enabled: boolean) {
    setState((s) => {
      const v = { ...s.vatCategories };
      if (enabled) v[`${type}:${name}`] = true;
      else delete v[`${type}:${name}`];
      return { ...s, vatCategories: v };
    });
  },
  setTypeVat(type: TxType, enabled: boolean) {
    setState((s) => {
      const v = { ...s.vatEnabledTypes };
      if (enabled) v[type] = true;
      else delete v[type];
      return { ...s, vatEnabledTypes: v };
    });
  },
  addSource(name: string) {
    setState((s) => {
      if (s.sources.includes(name)) return s;
      return { ...s, sources: [...s.sources, name].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })) };
    });
  },
  removeSource(name: string) {
    setState((s) => ({ ...s, sources: s.sources.filter((x) => x !== name) }));
  },
  updateSource(oldName: string, newName: string) {
    setState((s) => ({
      ...s,
      sources: s.sources.map(src => src === oldName ? newName : src).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })),
      transactions: s.transactions.map(t => {
        let changed = false;
        const patch: Partial<Transaction> = {};
        if (t.source === oldName) { patch.source = newName; changed = true; }
        if (t.destinationSource === oldName) { patch.destinationSource = newName; changed = true; }
        return changed ? { ...t, ...patch } : t;
      })
    }));
  },
  updateCategory(type: TxType, oldName: string, newName: string) {
    setState((s) => {
      const key = type === "income" ? "incomeCategories" : 
                  type === "expense" ? "expenseCategories" :
                  type === "transfer" ? "transferCategories" :
                  type === "advance" ? "advanceCategories" : "reimbursementCategories";
      const updated = s[key].map(c => c === oldName ? newName : c).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
      return {
        ...s,
        [key]: updated,
        vatCategories: (() => {
          const v = { ...s.vatCategories };
          if (v[`${type}:${oldName}`]) v[`${type}:${newName}`] = true;
          delete v[`${type}:${oldName}`];
          return v;
        })(),
        transactions: s.transactions.map(t => 
          (t.type === type && t.category === oldName) ? { ...t, category: newName } : t
        ),
        plannedBills: type === "expense"
          ? s.plannedBills.map(b => b.category === oldName ? { ...b, category: newName } : b)
          : s.plannedBills
      };
    });
  },
  addAiKey(key: AiKey) {
    setState((s) => {
      const isFirst = s.aiKeys.length === 0;
      const newKey = { ...key, isDefault: isFirst || key.isDefault };
      const nextKeys = [...s.aiKeys, newKey].map(k => 
        newKey.isDefault && k.id !== newKey.id ? { ...k, isDefault: false } : k
      );
      
      let aiConfig = s.aiConfig;
      if (newKey.isDefault) {
        aiConfig = { apiKey: newKey.key, provider: newKey.provider };
      }
      
      return { ...s, aiKeys: nextKeys, aiConfig };
    });
  },
  removeAiKey(id: string) {
    setState((s) => {
      const nextKeys = s.aiKeys.filter(k => k.id !== id);
      if (nextKeys.length > 0 && !nextKeys.some(k => k.isDefault)) {
        nextKeys[0].isDefault = true;
      }
      const defaultKey = nextKeys.find(k => k.isDefault);
      const aiConfig = defaultKey 
        ? { apiKey: defaultKey.key, provider: defaultKey.provider }
        : { apiKey: "", provider: "unknown" as AiProvider };
      return { ...s, aiKeys: nextKeys, aiConfig };
    });
  },
  updateAiKey(id: string, patch: Partial<AiKey>) {
    setState((s) => {
      const nextKeys = s.aiKeys.map(k => k.id === id ? { ...k, ...patch } : k);
      const defaultKey = nextKeys.find(k => k.isDefault);
      const aiConfig = defaultKey 
        ? { apiKey: defaultKey.key, provider: defaultKey.provider }
        : s.aiConfig;
      return { ...s, aiKeys: nextKeys, aiConfig };
    });
  },
  setDefaultAiKey(id: string) {
    setState((s) => {
      const nextKeys = s.aiKeys.map(k => ({ ...k, isDefault: k.id === id }));
      const defaultKey = nextKeys.find(k => k.isDefault);
      if (!defaultKey) return s;
      return {
        ...s,
        aiKeys: nextKeys,
        aiConfig: { apiKey: defaultKey.key, provider: defaultKey.provider }
      };
    });
  },
  reset() {
    setState(() => initialState);
  },
  resetData(options: {
    allTransactions?: boolean;
    incomeTransactions?: boolean;
    expenseTransactions?: boolean;
    vatTransactions?: boolean;
    categories?: boolean;
    settings?: boolean;
  }) {
    setState((s) => {
      let transactions = [...s.transactions];
      if (options.allTransactions) {
        transactions = [];
      } else {
        if (options.incomeTransactions) {
          transactions = transactions.filter((t) => t.type !== "income");
        }
        if (options.expenseTransactions) {
          transactions = transactions.filter((t) => t.type !== "expense");
        }
        if (options.vatTransactions) {
          transactions = transactions.filter((t) => !t.vat);
        }
      }

      let incomeCategories = s.incomeCategories;
      let expenseCategories = s.expenseCategories;
      let transferCategories = s.transferCategories;
      let advanceCategories = s.advanceCategories;
      let reimbursementCategories = s.reimbursementCategories;

      let vatCategories = s.vatCategories;
      let vatEnabledTypes = s.vatEnabledTypes;

      if (options.categories) {
        incomeCategories = DEFAULT_INCOME_CATEGORIES;
        expenseCategories = DEFAULT_EXPENSE_CATEGORIES;
        transferCategories = DEFAULT_TRANSFER_CATEGORIES;
        advanceCategories = DEFAULT_ADVANCE_CATEGORIES;
        reimbursementCategories = DEFAULT_REIMBURSEMENT_CATEGORIES;
        vatCategories = {};
        vatEnabledTypes = {};
      }

      let nextState = {
        ...s,
        transactions,
        incomeCategories,
        expenseCategories,
        transferCategories,
        advanceCategories,
        reimbursementCategories,
        vatCategories,
        vatEnabledTypes,
      };

      if (options.settings) {
        nextState = {
          ...nextState,
          currency: initialState.currency,
          vatRate: initialState.vatRate,
          monthlyIncomeBudget: initialState.monthlyIncomeBudget,
          monthlyExpenseBudget: initialState.monthlyExpenseBudget,
          monthlyBudgets: initialState.monthlyBudgets,
          vatCategories: {},
          vatEnabledTypes: {},
          appLockPin: initialState.appLockPin,
          biometricsEnabled: initialState.biometricsEnabled,
          hidePageHeadings: initialState.hidePageHeadings,
          hideSettingsDescriptions: initialState.hideSettingsDescriptions,
          dateDisplayFormat: initialState.dateDisplayFormat,
          theme: initialState.theme,
          colorTheme: initialState.colorTheme,
          hapticFeedback: initialState.hapticFeedback,
          aiReceiptMode: initialState.aiReceiptMode,
          aiStatementMode: initialState.aiStatementMode,
          aiAssistantEnabled: initialState.aiAssistantEnabled,
          aiWritePermissionEnabled: initialState.aiWritePermissionEnabled,
          aiPredictiveEnabled: initialState.aiPredictiveEnabled,
          aiVoicePreference: initialState.aiVoicePreference,
          aiVoiceOutputEnabled: initialState.aiVoiceOutputEnabled,
          aiKeys: [],
          aiApiKey: "",
          grokApiKey: "",
          aiProvider: "auto",
          aiConfig: { apiKey: "", provider: "unknown" },
          plannedBills: [],
          billAssignments: {},
          sources: [],
          syncDevices: [],
        };
      }

      return nextState;
    });
  },
  updateDeviceName(name: string) {
    setState((s) => ({
      ...s,
      cloud: { ...s.cloud, deviceName: name },
      syncDevices: s.syncDevices.map((d) => (d.id === s.cloud.deviceId ? { ...d, name } : d)),
    }));
  },
  removeSyncDevice(deviceId: string) {
    setState((s) => ({
      ...s,
      syncDevices: s.syncDevices.filter((d) => d.id !== deviceId),
    }));
  },
  recordSyncInfo(timestamp: string) {
    setState((s) => {
      const device: SyncDevice = {
        id: s.cloud.deviceId,
        name: s.cloud.deviceName,
        lastSyncAt: timestamp,
      };
      const exists = s.syncDevices.some(d => d.id === device.id);
      const syncDevices = exists 
        ? s.syncDevices.map(d => d.id === device.id ? device : d)
        : [...s.syncDevices, device];
      return { ...s, syncDevices };
    });
  },
  setCloud(patch: Partial<CloudConfig>) {
    setState((s) => ({ ...s, cloud: { ...s.cloud, ...patch } }));
  },
  setAiReceiptMode: (m: AiMode) => {
    setState((s) => ({ ...s, aiReceiptMode: m }));
  },
  setAiStatementMode: (m: AiMode) => {
    setState((s) => ({ ...s, aiStatementMode: m }));
  },
  setAiMode(mode: AiMode) {
    setState((s) => ({ ...s, aiReceiptMode: mode, aiStatementMode: mode }));
  },
  setAiAssistantEnabled: (enabled: boolean) => {
    setState((s) => ({ ...s, aiAssistantEnabled: enabled }));
  },
  setAiWritePermissionEnabled: (enabled: boolean) => {
    setState((s) => ({ ...s, aiWritePermissionEnabled: enabled }));
  },
  setAiPredictiveEnabled: (enabled: boolean) => {
    setState((s) => ({ ...s, aiPredictiveEnabled: enabled }));
  },
  setAiVoicePreference: (voice: string) => {
    setState((s) => ({ ...s, aiVoicePreference: voice }));
  },
  setAiVoiceOutputEnabled: (enabled: boolean) => {
    setState((s) => ({ ...s, aiVoiceOutputEnabled: enabled }));
  },
  setAiVoiceEngine: (engine: "cloud-ai" | "device") => {
    setState((s) => ({ ...s, aiVoiceEngine: engine }));
  },
  setAiCloudVoice: (voice: "nova" | "alloy" | "echo" | "fable" | "onyx" | "shimmer" | "ash" | "coral" | "sage") => {
    setState((s) => ({ ...s, aiCloudVoice: voice }));
  },
  setAppLanguage: (lang: string) => {
    setState((s) => ({ ...s, appLanguage: lang }));
  },

  setAiConfig(configOrKey: AiConfig | string, provider?: AiProvider) {
    setState((s) => {
      let apiKey = "";
      let prov: any = "auto";
      if (typeof configOrKey === "string") {
        apiKey = configOrKey;
        prov = provider || "auto";
      } else {
        apiKey = configOrKey.apiKey;
        prov = configOrKey.provider;
      }
      if (prov === "auto" || prov === "unknown" || !prov) {
        prov = detectProv(apiKey);
      }
      return {
        ...s,
        aiApiKey: apiKey,
        grokApiKey: apiKey,
        aiProvider: prov,
        aiConfig: { apiKey, provider: prov },
      };
    });
  },
  setGrokKey(key: string) {
    const provider = detectProv(key);
    setState((s) => ({
      ...s,
      grokApiKey: key,
      aiApiKey: key,
      aiProvider: provider === "unknown" ? "auto" : provider,
      aiConfig: { apiKey: key, provider },
    }));
  },
  /** Insert multiple imported transactions, skipping exact duplicates (same date+name+amount). */
  bulkAddTransactions(txs: Omit<Transaction, "id">[]) {
    setState((s) => {
      const existing = new Set(
        s.transactions.map((t) => `${t.date}|${t.name}|${t.amount}|${t.type}`),
      );
      const novel = txs
        .filter((t) => !existing.has(`${t.date}|${t.name}|${t.amount}|${t.type}`))
        .map((t) => ({ ...t, id: uid() }));
      return { ...s, transactions: [...novel, ...s.transactions] };
    });
  },
  replaceAll(partial: Partial<BudgetState>) {
    setState((s) => ({ ...s, ...partial }));
  },
  addBill(bill: Omit<PlannedBill, "id" | "createdAt">) {
    const id = uid();
    const newBill: PlannedBill = { ...bill, id, createdAt: new Date().toISOString() };
    setState((s) => ({ ...s, plannedBills: [newBill, ...s.plannedBills] }));
    return id;
  },
  addPlannedBill(bill: Omit<PlannedBill, "id" | "createdAt">) {
    return this.addBill(bill);
  },
  updateBill(id: string, patch: Partial<PlannedBill>) {
    setState((s) => ({
      ...s,
      plannedBills: s.plannedBills.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  },
  deleteBill(id: string) {
    setState((s) => {
      const assignments = { ...s.billAssignments };
      for (const k of Object.keys(assignments)) {
        if (assignments[k] === id) delete assignments[k];
      }
      return {
        ...s,
        plannedBills: s.plannedBills.filter((b) => b.id !== id),
        billAssignments: assignments,
      };
    });
  },
  deletePlannedBill(id: string) {
    this.deleteBill(id);
  },
  /** Assign a transaction to a bill (or "" to explicitly exclude it from auto-match) */
  assignTxToBill(txId: string, billId: string) {
    setState((s) => ({
      ...s,
      billAssignments: { ...s.billAssignments, [txId]: billId },
    }));
  },
  /** Clear a manual override, restoring default auto-match behaviour */
  clearTxAssignment(txId: string) {
    setState((s) => {
      if (!(txId in s.billAssignments)) return s;
      const next = { ...s.billAssignments };
      delete next[txId];
      return { ...s, billAssignments: next };
    });
  },
  /** Pause/snooze a recurring bill until a future YYYY-MM month (Moratorium) */
  pauseBill(id: string, pausedUntil: string, pauseReason?: string) {
    setState((s) => ({
      ...s,
      plannedBills: s.plannedBills.map((b) =>
        b.id === id ? { ...b, pausedUntil, pauseReason: pauseReason || "Paused" } : b
      ),
    }));
  },
  /** Resume a paused recurring bill immediately */
  resumeBill(id: string) {
    setState((s) => ({
      ...s,
      plannedBills: s.plannedBills.map((b) =>
        b.id === id ? { ...b, pausedUntil: undefined, pauseReason: undefined } : b
      ),
    }));
  },
  // ── Financial Goals & Guardrails ────────────────────────────────────────
  addGoal(goal: Omit<FinancialGoal, "id" | "createdAt" | "contributions" | "guardrails"> & { guardrails?: Partial<GoalGuardrails> }) {
    const id = uid();
    const newGoal: FinancialGoal = {
      ...goal,
      id,
      createdAt: new Date().toISOString(),
      contributions:
        goal.currentAmount > 0
          ? [{ id: uid(), amount: goal.currentAmount, date: new Date().toISOString().slice(0, 10), type: "deposit", note: "Initial balance" }]
          : [],
      guardrails: { ...DEFAULT_GOAL_GUARDRAILS, ...(goal.guardrails || {}) },
    };
    setState((s) => ({ ...s, goals: [newGoal, ...(s.goals || [])] }));
    return id;
  },
  updateGoal(id: string, patch: Partial<FinancialGoal>) {
    setState((s) => ({
      ...s,
      goals: (s.goals || []).map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  },
  deleteGoal(id: string) {
    setState((s) => ({
      ...s,
      goals: (s.goals || []).filter((g) => g.id !== id),
    }));
  },
  contributeToGoal(id: string, amount: number, note?: string) {
    if (amount <= 0) return;
    const entry = {
      id: uid(),
      amount,
      date: new Date().toISOString().slice(0, 10),
      type: "deposit" as const,
      note: note?.trim() || undefined,
    };
    setState((s) => ({
      ...s,
      goals: (s.goals || []).map((g) =>
        g.id === id
          ? {
              ...g,
              currentAmount: Math.round((g.currentAmount + amount) * 100) / 100,
              contributions: [entry, ...(g.contributions || [])],
            }
          : g
      ),
    }));
  },
  withdrawFromGoal(id: string, amount: number, note?: string, isEmergency = false) {
    if (amount <= 0) return;
    const entry = {
      id: uid(),
      amount,
      date: new Date().toISOString().slice(0, 10),
      type: "withdrawal" as const,
      note: note?.trim() || undefined,
      isEmergency,
    };
    setState((s) => ({
      ...s,
      goals: (s.goals || []).map((g) =>
        g.id === id
          ? {
              ...g,
              currentAmount: Math.max(0, Math.round((g.currentAmount - amount) * 100) / 100),
              contributions: [entry, ...(g.contributions || [])],
            }
          : g
      ),
    }));
  },
  // ── Month-End Period Locking & Version History (Payroll Pro Pattern) ────
  lockPeriod(period: string, note?: string) {
    setState((s) => {
      const monthTxs = s.transactions.filter((t) => t.date && t.date.startsWith(period));
      let income = 0;
      let expense = 0;
      for (const tx of monthTxs) {
        if (tx.type === "income" || tx.type === "reimbursement") income += tx.amount;
        else if (tx.type === "expense" || tx.type === "advance") expense += tx.amount;
      }
      const existing = s.lockedPeriods?.[period];
      const nextVersion = (existing?.currentVersion || 0) + 1;
      const snapshot: PeriodSnapshot = {
        version: nextVersion,
        lockedAt: new Date().toISOString(),
        note: note?.trim() || undefined,
        totals: {
          income: Math.round(income * 100) / 100,
          expense: Math.round(expense * 100) / 100,
          net: Math.round((income - expense) * 100) / 100,
          txCount: monthTxs.length,
        },
      };
      return {
        ...s,
        lockedPeriods: {
          ...(s.lockedPeriods || {}),
          [period]: {
            period,
            locked: true,
            currentVersion: nextVersion,
            history: [snapshot, ...(existing?.history || [])],
          },
        },
      };
    });
  },
  unlockPeriod(period: string) {
    setState((s) => {
      const existing = s.lockedPeriods?.[period];
      if (!existing) return s;
      return {
        ...s,
        lockedPeriods: {
          ...s.lockedPeriods,
          [period]: { ...existing, locked: false },
        },
      };
    });
  },
};

export function formatMoney(amount: number, currency = state.currency) {
  const sign = amount < 0 ? "-" : "";
  const n = Math.abs(amount).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${sign}${currency}${n}`;
}

export function monthKey(date: string) {
  return date.slice(0, 7); // YYYY-MM
}

export function yearOf(date: string) {
  return date.slice(0, 4);
}

/**
 * Get the effective income/expense budget for a given YYYY-MM.
 * Returns the month-specific override if set, otherwise the global default.
 */
export function getBudgetFor(
  s: Pick<BudgetState, "monthlyBudgets" | "monthlyIncomeBudget" | "monthlyExpenseBudget">,
  yearMonth: string
): MonthBudget {
  return (
    s.monthlyBudgets?.[yearMonth] ??
    { income: s.monthlyIncomeBudget, expense: s.monthlyExpenseBudget }
  );
}

/**
 * Determine which bill (if any) a transaction is attributed to for a given month.
 * Manual overrides in `billAssignments` win over category-based auto-matching.
 * Returns null when the tx has been explicitly excluded or when nothing matches.
 */
export function billIdForTx(
  tx: Transaction,
  bills: PlannedBill[],
  assignments: Record<string, string>
): string | null {
  if (tx.type !== "expense") return null;
  if (tx.id in assignments) {
    const v = assignments[tx.id];
    return v ? v : null;
  }
  const auto = bills.find((b) => b.active && b.autoMatch && b.category === tx.category);
  return auto ? auto.id : null;
}

// ── Native device detection (Capacitor) ───────────────────────────────────
// (helper below)
if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
  Device.getInfo().then((info) => {
    const newName = (info.name && info.name !== info.model) 
      ? `${info.name} (${info.model})` 
      : (info.model || "Mobile Device");
    
    const currentState = getBudgetState();
    const currentName = currentState.cloud.deviceName;
    const defaultName = getDefaultDeviceName();
    
    // Only auto-update if the user hasn't manually customized the name
    if (!currentName || currentName === defaultName || currentName === "My Device") {
      budgetActions.updateDeviceName(newName);
    }
  }).catch(console.error);
}
/** Whether a given transaction type + category is configured as VAT-applicable. */
export function isVatCategory(
  vatCategories: Record<string, boolean> | undefined,
  type: TxType,
  category: string
): boolean {
  if (!vatCategories || !category) return false;
  return !!vatCategories[`${type}:${category}`];
}

/** Whether VAT is enabled for the given transaction type. */
export function isVatEnabledForType(
  vatEnabledTypes: Record<string, boolean> | undefined,
  type: TxType
): boolean {
  if (!vatEnabledTypes) return false;
  return !!vatEnabledTypes[type];
}
