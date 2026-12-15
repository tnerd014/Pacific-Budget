/// <reference path="./electron.d.ts" />
import { useEffect, useState, useRef } from "react";
import {
  Search,
  Minus,
  Square,
  X,
  Maximize2,
  Moon,
  Sun,
  CloudUpload,
  CheckCircle2,
  AlertCircle,
  RotateCw,
} from "lucide-react";
import appIconUrl from "/icon-192.png?url";
import { useBudget, budgetActions, getBudgetState } from "@/lib/budget-store";
import { getAccessToken, uploadBudgetFile } from "@/lib/google-drive";
import { useSearchStore } from "@/lib/search-store";
import { t } from "@/lib/i18n";
import { LanguageSelector } from "@/components/budget/LanguageSelector";

const isElectron = !!window.electronAPI?.isElectron;
const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const ENV_DESKTOP_CLIENT_ID = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string | undefined)?.trim() ?? "";

function isDriveNewer(driveModifiedAt: string | null, lastSyncAt: string | null): boolean {
  if (!driveModifiedAt || !lastSyncAt) return false;
  return new Date(driveModifiedAt) > new Date(lastSyncAt);
}

export function TitleBar() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const theme = useBudget((s) => s.theme);
  const [isMaximized, setIsMaximized] = useState(false);
  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "done" | "err">("idle");
  const [online, setOnline] = useState(true);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Search store – shared with CommandPalette
  const query = useSearchStore((s) => s.query);
  const open = useSearchStore((s) => s.open);
  const setQuery = useSearchStore((s) => s.setQuery);
  const setOpen = useSearchStore((s) => s.setOpen);
  const setSelectedIndex = useSearchStore((s) => s.setSelectedIndex);

  // Budget store selectors
  const cloud = useBudget((s) => s.cloud);
  const isGoogleConnected = !!cloud.lastSyncAt;

  // Track online status
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Cleanup sync timer on unmount
  useEffect(() => () => { if (syncTimerRef.current) clearTimeout(syncTimerRef.current); }, []);

  // Keyboard shortcut: Ctrl+K focuses & opens search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        searchRef.current?.focus();
        setOpen(true);
      }
      if (e.key === "Escape") {
        setOpen(false);
        searchRef.current?.blur();
      }
      // Arrow navigation
      if (open) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIndex((i) => i + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIndex((i) => Math.max(0, i - 1));
        } else if (e.key === "Enter") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("execute-search-selection"));
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, setOpen, setSelectedIndex]);

  const handleQuickSync = async () => {
    if (syncState === "syncing") return;
    const fullState = getBudgetState();
    const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
    const clientId = baseClientId || fullState.cloud.googleClientId;
    if (!clientId) return;
    try {
      setSyncState("syncing");
      const token = await getAccessToken(clientId);
      const { exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
      const buf = await exportToXlsxBuffer(fullState);
      const fileId = await uploadBudgetFile(token, buf, fullState.cloud.driveFileId, clientId);
      const now = new Date().toISOString();
      budgetActions.setCloud({ driveFileId: fileId, lastSyncAt: now, driveModifiedAt: now });
      setSyncState("done");
      syncTimerRef.current = setTimeout(() => setSyncState("idle"), 2500);
    } catch {
      setSyncState("err");
      syncTimerRef.current = setTimeout(() => setSyncState("idle"), 2500);
    }
  };

  const toggleTheme = () => {
    const nextDark = !isDark;
    budgetActions.setTheme(nextDark ? "dark" : "light");
  };

  useEffect(() => {
    if (!isElectron) return;
    window.electronAPI!.isMaximized().then(setIsMaximized);
    window.electronAPI!.getAppVersion();
    const cleanup = window.electronAPI!.onMaximizeChange(setIsMaximized);
    return cleanup;
  }, []);

  if (!isElectron) return null;

  return (
    <header
      className="electron-titlebar fixed top-0 left-0 right-0 z-[9999] flex items-center h-[40px] select-none border-b border-border"
      dir="ltr"
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
    >
      {/* Left: Logo + App Name + Reload + Toggle Theme */}
      <div className="flex items-center gap-2 px-4 shrink-0 h-full">
        <img
          src={appIconUrl}
          alt="Pacific Budget"
          className="h-5 w-5 rounded-md object-contain"
          draggable={false}
        />
        <span className="text-[13px] font-semibold text-foreground tracking-tight whitespace-nowrap mr-1">
          Pacific Budget
        </span>

        {/* Reload, Language & Theme Toggle next to title */}
        <div className="flex items-center gap-0.5" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
          <button
            onClick={() => window.location.reload()}
            title="Reload"
            className="titlebar-btn group"
            aria-label="Reload application"
          >
            <RotateCw className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
          </button>
          <LanguageSelector variant="titlebar" />
          <button
            onClick={toggleTheme}
            title="Toggle Theme"
            className="titlebar-btn group"
            aria-label="Toggle Theme"
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            )}
          </button>
        </div>
      </div>

      {/* Centre: Inline live search input — dropdown attaches here via CommandPalette */}
      <div
        className="flex-1 flex justify-center px-4 h-full items-center gap-1"
      >
        <div className="relative w-full max-w-sm" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
          <div
            className={`flex items-center w-full h-7 rounded-full transition-all duration-200 bg-muted/60 ring-1 px-2.5 text-[12px] ${
              open
                ? "ring-primary/50 bg-background shadow-sm rounded-b-none rounded-t-full"
                : "ring-border/50 hover:bg-secondary"
            }`}
          >
            <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-2" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setOpen(true)}
              placeholder={t("search.placeholder", appLanguage)}
              className="flex-1 bg-transparent outline-none text-[12px] text-foreground placeholder:text-muted-foreground min-w-0"
              aria-label="Search"
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                onMouseDown={(e) => {
                  e.preventDefault(); // keep focus
                  setQuery("");
                  setSelectedIndex(0);
                }}
                className="ml-1 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-muted-foreground font-mono bg-secondary/50 border border-border/50 ml-2 whitespace-nowrap">
                Ctrl K
              </kbd>
            )}
          </div>
        </div>

        {/* Quick Backup — moved beside search */}
        {isGoogleConnected && (
          <button
            onClick={handleQuickSync}
            disabled={syncState === "syncing" || !online}
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
            title={[
              cloud.connectedEmail ? `Account: ${cloud.connectedEmail}` : "Google Drive",
              isDriveNewer(cloud.driveModifiedAt, cloud.lastSyncAt) ? " · Drive has newer data" : "",
              syncState === "syncing" ? " · Backing up…" :
              syncState === "done"    ? " · Backed up!" :
              syncState === "err"     ? " · Back up failed" : "",
            ].join("")}
            aria-label="Back up to Google Drive"
            className={`titlebar-btn group relative ${
              syncState === "done"
                ? "text-emerald-500"
                : syncState === "err"
                ? "text-red-400"
                : "text-emerald-600/80 hover:text-emerald-600 dark:text-emerald-500/80 dark:hover:text-emerald-500"
            } transition-colors`}
          >
            {syncState === "done" ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : syncState === "err" ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <CloudUpload
                className={`h-4 w-4 ${syncState === "syncing" ? "animate-pulse" : ""}`}
              />
            )}
            {/* Amber dot: Drive has a newer version */}
            {isDriveNewer(cloud.driveModifiedAt, cloud.lastSyncAt) && syncState === "idle" && (
              <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </button>
        )}
      </div>

      {/* Right: Window controls */}
      <div
        className="flex items-center shrink-0 h-full ml-auto"
        style={{ 
          WebkitAppRegion: "no-drag", 
          paddingRight: "calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))" 
        } as React.CSSProperties}
      >
        <button
          onClick={() => window.electronAPI!.minimizeToTray()}
          title="Minimize to Tray"
          className="titlebar-btn group"
          aria-label="Minimize to tray"
        >
          <svg className="h-3.5 w-3.5 text-muted-foreground dark:text-foreground/90 group-hover:text-foreground dark:group-hover:text-white transition-colors" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="3" />
            <path d="M16 8L10 14" />
            <path d="M15 14H10V9" />
          </svg>
        </button>
      </div>
    </header>
  );
}
