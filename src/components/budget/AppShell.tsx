import { useCallback, useEffect, useState, useRef, useSyncExternalStore, lazy, Suspense, Fragment, startTransition, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ListOrdered,
  ArrowDownRight,
  ArrowUpRight,
  Receipt,
  Settings as SettingsIcon,
  Plus,
  FileUp,
  CloudUpload,
  CheckCircle2,
  List,
  TrendingUp,
  TrendingDown,
  HandCoins,
  ArrowRightLeft,
  Menu,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Mic,
  Target,
  QrCode,
  Table2,
  FileSpreadsheet,
  ChevronDown,
  MoreHorizontal,
} from "lucide-react";
import { registerBackHandler } from "@/lib/mobile-back-handler";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBudget, budgetActions, getBudgetState } from "@/lib/budget-store";
import { useWorkspaces } from "@/lib/workspace-store";
import { isRtlLanguage, resolveEffectiveLanguage, t, subscribeLocaleChange, getLocaleVersion, ensureLocaleLoaded } from "@/lib/i18n";
import { SETTINGS_TABS, getSettingsTabLabel } from "@/lib/settings-constants";
import { haptic } from "@/lib/haptics";
import { useKeyboardVisible } from "@/lib/use-keyboard-visible";
import type { ParsedShareTransaction } from "@/lib/share-intent";

const VoiceTransactionWidget = lazy(() =>
  import("@/components/budget/VoiceTransactionWidget").then((m) => ({ default: m.VoiceTransactionWidget }))
);
// Heavy dialogs are lazy-loaded so they don't ship in the initial JS bundle.
// This cut the first-paint work dramatically on mobile.
const loadTransactionDialog = () =>
  import("@/components/budget/TransactionDialog").then((m) => ({ default: m.TransactionDialog }));
const loadImportDialog = () =>
  import("@/components/budget/ImportDialog").then((m) => ({ default: m.ImportDialog }));
const loadQrSyncDialog = () =>
  import("@/components/budget/QrSyncDialog").then((m) => ({ default: m.QrSyncDialog }));
const loadQuickLedgerSheetModal = () =>
  import("@/components/budget/QuickLedgerSheetModal").then((m) => ({ default: m.QuickLedgerSheetModal }));
const loadUpdateCheckDialog = () =>
  import("@/components/budget/UpdateCheckDialog").then((m) => ({ default: m.UpdateCheckDialog }));
const loadExportExcelModal = () =>
  import("@/components/budget/ExportExcelModal").then((m) => ({ default: m.ExportExcelModal }));

const TransactionDialog = lazy(loadTransactionDialog);
const ImportDialog = lazy(loadImportDialog);
const QrSyncDialog = lazy(loadQrSyncDialog);
const QuickLedgerSheetModal = lazy(loadQuickLedgerSheetModal);
const UpdateCheckDialog = lazy(loadUpdateCheckDialog);
const ExportExcelModal = lazy(loadExportExcelModal);
const OnboardingModal = lazy(() =>
  import("@/components/budget/OnboardingModal").then((m) => ({ default: m.OnboardingModal }))
);
const AIAssistantWidget = lazy(() =>
  import("@/components/budget/AIAssistantWidget").then((m) => ({ default: m.AIAssistantWidget }))
);
const FeatureTour = lazy(() =>
  import("@/components/budget/FeatureTour").then((m) => ({ default: m.FeatureTour }))
);
import { getAccessToken, uploadBudgetFile } from "@/lib/google-drive";
import { TitleBar } from "@/electron/TitleBar";
import { StatusBar } from "@/electron/StatusBar";
import { UpdateBanner } from "@/components/budget/UpdateBanner";
import { WorkspaceSwitcher } from "@/components/budget/WorkspaceSwitcher";
import { LanguageSelector } from "@/components/budget/LanguageSelector";
import { CommandPalette } from "@/components/budget/CommandPalette";

function isDriveNewer(driveModifiedAt: string | null, lastSyncAt: string | null): boolean {
  if (!driveModifiedAt || !lastSyncAt) return false;
  return new Date(driveModifiedAt) > new Date(lastSyncAt);
}

const IS_ELECTRON = !!window.electronAPI?.isElectron;

const NAV: ReadonlyArray<{ label: string; i18nKey?: string; icon: any; to: string }> = [
  { label: "Dashboard", i18nKey: "nav.dashboard", icon: LayoutDashboard, to: "/" },
  { label: "Goals", icon: Target, to: "/goals" },
  { label: "Budgets", i18nKey: "nav.bills", icon: Wallet, to: "/bills" },
  { label: "Income", i18nKey: "nav.income", icon: TrendingUp, to: "/income" },
  { label: "Expenses", i18nKey: "nav.expenses", icon: TrendingDown, to: "/expenses" },
  { label: "Advances", i18nKey: "nav.advances", icon: HandCoins, to: "/advances" },
  { label: "Transfers", i18nKey: "nav.transfers", icon: ArrowRightLeft, to: "/transfers" },
  { label: "All Transactions", i18nKey: "nav.transactions", icon: List, to: "/transactions" },
  { label: "VAT", i18nKey: "nav.vat", icon: Receipt, to: "/vat" },
];

// Mobile nav has Home in the centre (position 3 of 5)
const MOBILE_NAV = [
  { to: "/bills", label: "Budgets", icon: Wallet },
  { to: "/income", label: "Income", icon: ArrowDownRight },
  { to: "/", label: "Home", icon: LayoutDashboard },
  { to: "/expenses", label: "Expenses", icon: ArrowUpRight },
  { to: "more", label: "More", icon: Menu },
] as const;

const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const ENV_DESKTOP_CLIENT_ID = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string | undefined)?.trim() ?? "";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const locationHref = useRouterState({ select: (s) => s.location.href });
  const locationSearch = useRouterState({ select: (s) => s.location.searchStr || "" });
  const navigate = useNavigate();
  const cloud = useBudget((s) => s.cloud);
  const vatRate = useBudget((s) => s.vatRate);
  const [txOpen, setTxOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [qrSyncOpen, setQrSyncOpen] = useState(false);
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [exportExcelOpen, setExportExcelOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [showOnboarding] = useState(() => {
    try { return !localStorage.getItem("pb_onboarding_seen"); } catch { return false; }
  });
  const [aiWidgetMounted, setAiWidgetMounted] = useState(false);
  const [tourMounted, setTourMounted] = useState(false);

  // Re-render when a non-English lazy locale finishes loading
  useSyncExternalStore(subscribeLocaleChange, getLocaleVersion, getLocaleVersion);

  useEffect(() => {
    const onStartTour = () => setTourMounted(true);
    const onAiKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "j" || e.key === "/")) {
        setAiWidgetMounted(true);
      }
    };
    window.addEventListener("pb-start-feature-tour", onStartTour);
    window.addEventListener("keydown", onAiKey);
    return () => {
      window.removeEventListener("pb-start-feature-tour", onStartTour);
      window.removeEventListener("keydown", onAiKey);
    };
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    return registerBackHandler("mobile-more-menu", () => {
      setMoreOpen(false);
      return true;
    });
  }, [moreOpen]);
  const [voiceWidgetOpen, setVoiceWidgetOpen] = useState(false);
  const [voiceData, setVoiceData] = useState<ParsedShareTransaction | null>(null);
  const [optimisticPath, setOptimisticPath] = useState<string | null>(null);
  const [optimisticTab, setOptimisticTab] = useState<string | null>(null);
  const isSettingsRoute = (optimisticPath || pathname).startsWith("/settings") || (optimisticPath || pathname).startsWith("/ai-tutorial");
  const [online, setOnline] = useState(true);
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "done" | "err">("idle");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem("pacific_sidebar_collapsed");
      if (stored !== null) return stored === "true";
    }
    return typeof window !== "undefined" ? window.innerWidth < 768 : false;
  });


  const activeWorkspaceId = useWorkspaces((s) => s.activeId);
  const isKeyboardVisible = useKeyboardVisible();
  const searchTab = new URLSearchParams(locationSearch).get("tab") || "budgets";
  const effectiveTab = optimisticTab || searchTab;
  const prevNavRef = useRef({ activeWorkspaceId, locationHref });

  useEffect(() => {
    if (
      prevNavRef.current.activeWorkspaceId !== activeWorkspaceId ||
      prevNavRef.current.locationHref !== locationHref
    ) {
      prevNavRef.current = { activeWorkspaceId, locationHref };
      const scrollContainer = document.getElementById("main-scroll-container");
      if (scrollContainer) scrollContainer.scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }, [activeWorkspaceId, locationHref]);

  // Idle-preload TransactionDialog so the primary "+ Add Transaction" click opens with 0ms chunk delay.
  useEffect(() => {
    const win = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(() => { void loadTransactionDialog(); }, { timeout: 2000 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => { void loadTransactionDialog(); }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const preloadQuickTools = useCallback(() => {
    void loadQuickLedgerSheetModal();
    void loadImportDialog();
    void loadExportExcelModal();
    void loadQrSyncDialog();
  }, []);

  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const instantNavRef = useRef<string | null>(null);
  // Long-press timer refs — used for both sidebar and mobile FAB
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressActiveRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem("pacific_sidebar_collapsed", String(next));
      return next;
    });
  };

  // ── Long-press handlers for voice entry ──────────────────────────────────
  const startLongPress = useCallback((e?: React.TouchEvent | React.MouseEvent) => {
    if (IS_ELECTRON) return;
    if (e && "touches" in e && e.touches.length > 0) {
      touchStartPosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else {
      touchStartPosRef.current = null;
    }
    longPressActiveRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressActiveRef.current = true;
      haptic("medium");
      try { navigator.vibrate?.(60); } catch { }
      setVoiceWidgetOpen(true);
    }, 450);
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStartPosRef.current || !longPressTimerRef.current) return;
    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
    // If finger moves more than 12px, cancel long-press so scrolling is not interrupted
    if (dx > 12 || dy > 12) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  }, []);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  }, []);

  const handleAddTxClick = useCallback(() => {
    // Only open normal dialog if the long-press did NOT fire
    if (!longPressActiveRef.current) {
      setTxOpen(true);
    }
    longPressActiveRef.current = false;
  }, []);

  const handleVoiceParsed = useCallback((parsed: ParsedShareTransaction) => {
    setVoiceWidgetOpen(false);
    setVoiceData(parsed);
    setTxOpen(true);
  }, []);

  const handleTxOpenChange = useCallback((o: boolean) => {
    setTxOpen(o);
    if (!o) setVoiceData(null);
  }, []);

  const navigateMobileNow = useCallback((to: string) => {
    if (pathname === to || instantNavRef.current === to) return;
    instantNavRef.current = to;
    setOptimisticPath(to);
    navigate({ to: to as never });
    window.setTimeout(() => {
      if (instantNavRef.current === to) instantNavRef.current = null;
    }, 500);
  }, [navigate, pathname]);

  const navigateDesktopNow = useCallback((to: string, search?: { tab: string }) => {
    const targetTab = search?.tab ?? null;
    if (pathname === to && (!targetTab || searchTab === targetTab)) return;
    setOptimisticPath(to);
    setOptimisticTab(targetTab);
    startTransition(() => {
      navigate({
        to: to as never,
        ...(search ? { search: search as never, replace: true } : {}),
      });
    });
  }, [navigate, pathname, searchTab]);

  useEffect(() => {
    setOptimisticPath(null);
    setOptimisticTab(null);
  }, [pathname, searchTab]);

  // Auto-reset optimisticPath if navigation is blocked or delayed
  useEffect(() => {
    if (!optimisticPath && !optimisticTab) return;
    const timer = setTimeout(() => {
      setOptimisticPath(null);
      setOptimisticTab(null);
    }, 450);
    return () => clearTimeout(timer);
  }, [optimisticPath, optimisticTab]);

  // Mark <body> so CSS can apply electron-specific padding
  useEffect(() => {
    if (IS_ELECTRON) document.body.classList.add("is-electron");
    return () => document.body.classList.remove("is-electron");
  }, []);

  // Listen for tour events to open/close mobile "More Options" menu and navigate to settings
  useEffect(() => {
    const handleOpenMore = () => setMoreOpen(true);
    const handleCloseMore = () => setMoreOpen(false);
    const handleNavigateSettings = () => navigate({ to: "/settings" as never });
    const handleOpenUpdate = () => setUpdateDialogOpen(true);
    const handleOpenExportExcel = () => setExportExcelOpen(true);
    window.addEventListener("pb-open-mobile-more", handleOpenMore);
    window.addEventListener("pb-close-mobile-more", handleCloseMore);
    window.addEventListener("pb-navigate-settings", handleNavigateSettings);
    window.addEventListener("pb-open-update-dialog", handleOpenUpdate);
    window.addEventListener("pb-open-export-excel", handleOpenExportExcel);
    return () => {
      window.removeEventListener("pb-open-mobile-more", handleOpenMore);
      window.removeEventListener("pb-close-mobile-more", handleCloseMore);
      window.removeEventListener("pb-navigate-settings", handleNavigateSettings);
      window.removeEventListener("pb-open-update-dialog", handleOpenUpdate);
      window.removeEventListener("pb-open-export-excel", handleOpenExportExcel);
    };
  }, [navigate]);

  const appLanguage = useBudget((s) => s.appLanguage || "system");
  const effectiveLang = resolveEffectiveLanguage(appLanguage);
  const isRtl = isRtlLanguage(effectiveLang);

  useEffect(() => {
    ensureLocaleLoaded(appLanguage);
  }, [appLanguage]);

  // Synchronize document dir (RTL/LTR) and lang attribute with appLanguage
  useEffect(() => {
    const html = document.documentElement;
    const effective = resolveEffectiveLanguage(appLanguage);
    const rtl = isRtlLanguage(effective);
    html.setAttribute("dir", rtl ? "rtl" : "ltr");
    html.setAttribute("lang", effective);
  }, [appLanguage]);

  // TitleBar search can open settings via custom event
  useEffect(() => {
    const handler = () => navigate({ to: "/settings" });
    window.addEventListener("open-settings", handler);
    return () => window.removeEventListener("open-settings", handler);
  }, [navigate]);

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

  const handleQuickSync = useCallback(async () => {
    if (syncState === "syncing") return;
    const fullState = getBudgetState();
    const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
    const clientId = baseClientId || fullState.cloud.googleClientId;
    if (!clientId) return;
    try {
      setSyncState("syncing");
      const token = await getAccessToken(clientId);
      // Dynamic import: keeps the ~400 KB `xlsx` bundle out of first paint.
      const { exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
      const buf = await exportToXlsxBuffer(fullState);
      const fileId = await uploadBudgetFile(token, buf, fullState.cloud.driveFileId, clientId);
      const now = new Date().toISOString();
      budgetActions.setCloud({ driveFileId: fileId, lastSyncAt: now, driveModifiedAt: now });
      setSyncState("done");
      doneTimerRef.current = setTimeout(() => setSyncState("idle"), 2500);
    } catch {
      setSyncState("err");
      doneTimerRef.current = setTimeout(() => setSyncState("idle"), 2500);
    }
  }, [syncState]);

  // Cleanup timer on unmount
  useEffect(() => () => { if (doneTimerRef.current) clearTimeout(doneTimerRef.current); }, []);

  // Global Keyboard Shortcuts (Ctrl+N, Ctrl+I, Ctrl+S, Ctrl+T)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;

      const target = e.target as HTMLElement | null;
      const isInput = target && (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable
      );

      const key = e.key.toLowerCase();

      if (key === "n" && !isInput) {
        e.preventDefault();
        setTxOpen(true);
      } else if (key === "i" && !isInput) {
        e.preventDefault();
        setImportOpen(true);
      } else if (key === "s") {
        e.preventDefault();
        handleQuickSync();
      } else if (key === "t" && !isInput) {
        e.preventDefault();
        const isDark = document.documentElement.classList.toggle("dark");
        budgetActions.setTheme(isDark ? "dark" : "light");
      }
    };

    window.addEventListener("keydown", handleGlobalShortcuts, { capture: true });
    return () => window.removeEventListener("keydown", handleGlobalShortcuts, { capture: true });
  }, [handleQuickSync]);

  // Show sync button only when connected to Google Drive
  const isGoogleConnected = !!cloud.lastSyncAt;

  // Derive current page label for mobile header
  const currentPath = optimisticPath || pathname;
  const pageLabelMap: Record<string, string> = {
    "/": "Dashboard",
    "/goals": "Goals",
    "/bills": "Budgets",
    "/income": "Income Tracker",
    "/expenses": "Expenses",
    "/advances": "Advances & Debt",
    "/transfers": "Transfers",
    "/transactions": "Ledger",
    "/vat": "VAT Reconciliation",
    "/ai-tutorial": "AI Setup Tutorial",
  };
  let pageLabel = pageLabelMap[currentPath];
  if (!pageLabel) {
    if (currentPath.startsWith("/settings")) pageLabel = "Settings";
    else pageLabel = "Pacific Budget";
  }

  return (
    <div key={effectiveLang} className={`bg-background ${isSettingsRoute ? "h-[100dvh] flex flex-col overflow-hidden" : "h-[100dvh] flex flex-col overflow-hidden md:h-auto md:min-h-screen md:flex md:overflow-visible"}`}>
      {showOnboarding && <Suspense fallback={null}><OnboardingModal /></Suspense>}
      {/* Electron custom title bar — only visible in desktop app */}
      <TitleBar />
      <UpdateBanner />
      {/* Electron status bar — only visible in desktop app */}
      <StatusBar syncState={syncState} />

      {/* ── Mobile App Header ── */}
      {/* NOTE: removed `backdrop-blur-md` — it forced the Android WebView to
          resample the layer beneath the sticky header on every scroll frame,
          which was a major source of scroll jank. Solid `bg-card` is free. */}
      <header className={`${IS_ELECTRON ? "hidden" : "md:hidden"} shrink-0 z-30 w-full border-b border-border bg-card pt-[env(safe-area-inset-top)]`} style={{ willChange: "transform", transform: "translateZ(0)" }}>
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 h-14">
          <Link to="/" className="flex items-center gap-2 min-w-0 flex-1 mr-1" data-tour="header-logo">
            <img
              src="./icon-192.png"
              alt="Pacific Budget Logo"
              className="h-8.5 w-8.5 shrink-0 rounded-xl shadow-xs shadow-primary/20 object-contain bg-background"
            />
            <div className="flex flex-col leading-tight min-w-0">
              <span className="text-[9px] font-medium text-muted-foreground tracking-wide uppercase truncate">
                Pacific Budget
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-semibold text-foreground truncate">{pageLabel}</span>
                {pathname === "/vat" && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold text-primary whitespace-nowrap shrink-0">
                    <Receipt className="h-2.5 w-2.5" />
                    {((vatRate || 0) * 100).toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!online && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                Offline
              </span>
            )}

            {/* Quick Backup button — only shows when signed in to Google Drive */}
            {isGoogleConnected && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleQuickSync}
                disabled={syncState === "syncing" || !online}
                data-tour="header-sync"
                aria-label="Back up to Google Drive"
                title={[
                  cloud.connectedEmail ? `Account: ${cloud.connectedEmail}` : "Google Drive",
                  isDriveNewer(cloud.driveModifiedAt, cloud.lastSyncAt) ? " · Drive has newer data" : "",
                  syncState === "syncing" ? " · Backing up…" : "",
                ].join("")}
                className={`relative h-9 w-9 rounded-full border transition-colors ${syncState === "done"
                  ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  : syncState === "err"
                    ? "bg-red-500/15 border-red-500/30 text-red-600 dark:text-red-400"
                    : "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-500 hover:bg-emerald-500/20"
                  }`}
              >
                {syncState === "done" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <CloudUpload
                    className={`h-4 w-4 ${syncState === "syncing" ? "animate-pulse" : ""}`}
                    strokeWidth={2.5}
                  />
                )}
                {/* Amber dot: Drive has a newer version */}
                {isDriveNewer(cloud.driveModifiedAt, cloud.lastSyncAt) && syncState === "idle" && (
                  <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-background" />
                )}
              </Button>
            )}

            {/* Data Storage & Safety Status Pill (tablets / larger mobile) */}
            {isGoogleConnected ? (
              <Link
                to="/settings"
                search={{ tab: "cloud" } as any}
                data-tour="header-storage"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                title="Your financial data is backed up to Cloud. Click to manage."
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Cloud Synced</span>
              </Link>
            ) : (
              <Link
                to="/settings"
                search={{ tab: "cloud" } as any}
                data-tour="header-storage"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors"
                title="Your data is saved safely on this device. Click to configure Cloud Backup."
              >
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                <span>{t("nav.deviceStorage", appLanguage)}</span>
              </Link>
            )}

            {/* Workspace Switcher in normal flex flow */}
            <WorkspaceSwitcher variant="inline" dataTour="workspace-switcher" />

            <LanguageSelector variant="header" />

            <Link
              to="/settings"
              preload="intent"
              aria-label="Settings"
              data-tour="settings"
              onClick={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "settings" } }))}
              className={`h-9 w-9 rounded-full transition-all border flex items-center justify-center ${currentPath.startsWith("/settings")
                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                : "bg-secondary/70 text-secondary-foreground hover:bg-secondary/90 border-secondary"
                }`}
            >
              <SettingsIcon className="h-4 w-4" strokeWidth={2.5} />
            </Link>
          </div>
        </div>
      </header>

      {/* ── Universal Sidebar Navigation ── */}
      <aside
        style={{ contain: "layout style" }}
        className={`flex flex-col fixed inset-y-0 z-30 pb-[env(safe-area-inset-bottom)] transition-[width] duration-150 ease-out overflow-hidden bg-sidebar text-sidebar-foreground ${isRtl ? "right-0 border-l border-sidebar-border" : "left-0 border-r border-sidebar-border"
          } ${sidebarCollapsed ? "w-[72px]" : "w-[240px]"
          } ${IS_ELECTRON ? "top-10 bottom-7 flex" : "pt-[env(safe-area-inset-top)] hidden md:flex"}`}
      >
        {/* ─── Brand Header ─── */}
        <div
          className={`h-[68px] shrink-0 flex items-center border-b border-sidebar-border ${sidebarCollapsed ? "justify-center px-0" : "px-4 justify-between"}`}
        >
          <button
            onClick={toggleSidebar}
            className="shrink-0 flex items-center justify-center h-8 w-8 rounded-md text-sidebar-foreground/65 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>

          {!sidebarCollapsed && (
            isSettingsRoute ? (
              <Link
                to="/"
                className="flex items-center gap-1.5 text-xs font-semibold text-sidebar-foreground/80 hover:text-sidebar-foreground transition-colors px-2.5 py-1 rounded-lg bg-sidebar-accent/70 hover:bg-sidebar-accent border border-sidebar-border"
                title={t("nav.backToDashboard", appLanguage)}
              >
                {isRtl ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
                <span>{t("nav.backToDashboard", appLanguage)}</span>
              </Link>
            ) : (
              <Link to="/" className="flex items-center min-w-0 group" title={t("nav.dashboard", appLanguage)}>
                <div className="flex flex-row items-baseline gap-1.5 leading-none min-w-0">
                  <span className="text-[14px] font-bold text-sidebar-primary tracking-[0.08em] uppercase whitespace-nowrap">Pacific</span>
                  <span className="text-[16px] font-extrabold text-sidebar-foreground whitespace-nowrap tracking-tight">Budget</span>
                </div>
              </Link>
            )
          )}
        </div>

        {/* ─── Navigation ─── */}
        <nav className="flex-1 min-h-0 py-4 flex flex-col overflow-y-auto overflow-x-hidden hide-scrollbar" style={{ gap: 2 }}>
          {isSettingsRoute ? (
            <>
              {!sidebarCollapsed && (
                <div className="px-4 mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sidebar-foreground/60 tracking-wider uppercase">{t("nav.settingsHeader", appLanguage)}</span>
                </div>
              )}

              {SETTINGS_TABS.map((tab) => {
                const active = currentPath.startsWith("/settings") && effectiveTab === tab.value;
                const Icon = tab.icon;
                const isAiTab = tab.value === "ai";
                const isTutorialActive = currentPath.startsWith("/ai-tutorial");

                return (
                  <Fragment key={tab.value}>
                    <Link
                      to="/settings"
                      search={{ tab: tab.value } as any}
                      replace={true}
                      preload="intent"
                      onPointerDown={(e) => {
                        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                          setOptimisticPath("/settings");
                          setOptimisticTab(tab.value);
                        }
                      }}
                      onClick={(e) => {
                        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                          e.preventDefault();
                          navigateDesktopNow("/settings", { tab: tab.value });
                        }
                      }}
                      data-tour={`settings-tab-${tab.value}`}
                      title={sidebarCollapsed ? getSettingsTabLabel(tab.value, appLanguage) : undefined}
                      className={`relative flex items-center mx-3 rounded-md transition-none active:scale-[0.99] ${sidebarCollapsed ? "justify-center h-10 w-10 mx-auto" : "px-3 py-2 gap-3"
                        } ${active
                          ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold shadow-sm"
                          : "text-sidebar-foreground/75 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                        }`}
                    >
                      <Icon
                        className="shrink-0"
                        style={{
                          width: sidebarCollapsed ? 20 : 18,
                          height: sidebarCollapsed ? 20 : 18,
                        }}
                        strokeWidth={active ? 2.5 : 2}
                      />
                      {!sidebarCollapsed && (
                        <span className="whitespace-nowrap text-sm">{getSettingsTabLabel(tab.value, appLanguage)}</span>
                      )}
                    </Link>

                    {isAiTab && (
                      <Link
                        to="/ai-tutorial"
                        preload="intent"
                        onPointerDown={(e) => {
                          if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                            setOptimisticPath("/ai-tutorial");
                          }
                        }}
                        onClick={(e) => {
                          if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                            e.preventDefault();
                            navigateDesktopNow("/ai-tutorial");
                          }
                        }}
                        title={sidebarCollapsed ? t("nav.aiTutorial", appLanguage) : undefined}
                        className={`relative flex items-center mx-3 rounded-md transition-none active:scale-[0.99] my-1 ${sidebarCollapsed
                          ? "justify-center h-9 w-9 mx-auto"
                          : "ml-7 mr-3 px-3 py-1.5 gap-2.5"
                          } ${isTutorialActive
                            ? "bg-sidebar-primary text-sidebar-primary-foreground font-bold shadow-sm"
                            : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                          }`}
                      >
                        <BookOpen
                          className="shrink-0"
                          style={{
                            width: sidebarCollapsed ? 18 : 15,
                            height: sidebarCollapsed ? 18 : 15,
                          }}
                          strokeWidth={isTutorialActive ? 2.5 : 2}
                        />
                        {!sidebarCollapsed && (
                          <span className="whitespace-nowrap text-xs font-semibold">{t("nav.aiTutorial", appLanguage)}</span>
                        )}
                      </Link>
                    )}
                  </Fragment>
                );
              })}
            </>
          ) : (
            <>
              {sidebarCollapsed ? (
                <div className="flex justify-center mb-2" data-tour="workspace-switcher">
                  <WorkspaceSwitcher iconOnly dataTour="workspace-switcher" />
                </div>
              ) : (
                <div className="px-3 mb-2" data-tour="workspace-switcher">
                  <WorkspaceSwitcher />
                </div>
              )}

              {NAV.map((n) => {
                const active = n.to === "/" ? currentPath === "/" : currentPath.startsWith(n.to);
                const Icon = n.icon;
                const tourAttr =
                  n.to === "/" ? "nav-home"
                    : n.to === "/goals" ? "nav-goals"
                      : n.to === "/bills" ? "nav-budget"
                        : n.to === "/income" ? "nav-income"
                          : n.to === "/expenses" ? "nav-expenses"
                            : n.to === "/advances" ? "nav-advances"
                              : n.to === "/transfers" ? "nav-transfers"
                                : n.to === "/transactions" ? "nav-transactions"
                                  : n.to === "/vat" ? "nav-vat"
                                    : undefined;

                return (
                  <Link
                    key={n.to}
                    to={n.to}
                    preload="intent"
                    onPointerDown={(e) => {
                      if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                        setOptimisticPath(n.to);
                      }
                    }}
                    onClick={(e) => {
                      if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                        e.preventDefault();
                        navigateDesktopNow(n.to);
                      }
                    }}
                    data-tour={tourAttr}
                    title={sidebarCollapsed ? n.label : undefined}
                    className={`relative flex items-center mx-3 rounded-md transition-none active:scale-[0.99] ${sidebarCollapsed ? "justify-center h-10 w-10 mx-auto" : "px-3 py-2 gap-3"
                      } ${active
                        ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold shadow-sm"
                        : "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                      }`}
                  >
                    <Icon
                      className="shrink-0"
                      style={{
                        width: sidebarCollapsed ? 20 : 18,
                        height: sidebarCollapsed ? 20 : 18,
                      }}
                      strokeWidth={active ? 2.5 : 2}
                    />
                    {!sidebarCollapsed && (
                      <span className="whitespace-nowrap text-sm font-medium">
                        {n.i18nKey ? t(n.i18nKey, appLanguage) : n.label}
                      </span>
                    )}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        {/* ─── Bottom Action Zone (Split Primary + Tools Popover) ─── */}
        {!isSettingsRoute && (
          <div className="shrink-0 px-3 py-3 border-t border-sidebar-border">
            <DropdownMenu modal={false}>
              {sidebarCollapsed ? (
                <div className="flex flex-col items-center gap-1.5">
                  <Button
                    data-tour="add-transaction"
                    onMouseEnter={() => { void loadTransactionDialog(); }}
                    onFocus={() => { void loadTransactionDialog(); }}
                    onMouseDown={startLongPress}
                    onMouseUp={cancelLongPress}
                    onMouseLeave={cancelLongPress}
                    onTouchStart={startLongPress}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={cancelLongPress}
                    onTouchCancel={cancelLongPress}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={handleAddTxClick}
                    title="Add Transaction (long-press for voice)"
                    className="w-10 h-10 rounded-md p-0 justify-center font-semibold shadow-none active:scale-95 transition-transform duration-75"
                  >
                    <Plus className="h-5 w-5 shrink-0" strokeWidth={2.5} />
                  </Button>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      onMouseEnter={preloadQuickTools}
                      onPointerDown={preloadQuickTools}
                      aria-label="More quick actions"
                      title="Quick Sheet, Import, Export Excel, QR Sync"
                      className="w-10 h-8 rounded-md p-0 justify-center text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 active:scale-95 transition-transform duration-75"
                    >
                      <MoreHorizontal className="h-4 w-4 shrink-0" />
                    </Button>
                  </DropdownMenuTrigger>
                </div>
              ) : (
                <div className="flex items-stretch w-full rounded-md overflow-hidden bg-primary text-primary-foreground">
                  <button
                    type="button"
                    data-tour="add-transaction"
                    onMouseEnter={() => { void loadTransactionDialog(); }}
                    onFocus={() => { void loadTransactionDialog(); }}
                    onMouseDown={startLongPress}
                    onMouseUp={cancelLongPress}
                    onMouseLeave={cancelLongPress}
                    onTouchStart={startLongPress}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={cancelLongPress}
                    onTouchCancel={cancelLongPress}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={handleAddTxClick}
                    title="Long-press for voice entry"
                    className="flex-1 min-w-0 h-10 px-3 flex items-center justify-start gap-2 font-semibold text-sm hover:bg-black/10 active:bg-black/15 cursor-pointer"
                  >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                    <span className="truncate whitespace-nowrap">
                      {t("dashboard.addTransaction", appLanguage)}
                    </span>
                  </button>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      onMouseEnter={preloadQuickTools}
                      onPointerDown={preloadQuickTools}
                      aria-label="More quick actions"
                      title="Quick Sheet, Import, Export Excel, QR Sync"
                      className="w-9 h-10 shrink-0 flex items-center justify-center border-l border-primary-foreground/20 hover:bg-black/10 active:bg-black/15 cursor-pointer"
                    >
                      <ChevronDown className="h-4 w-4 shrink-0" />
                    </button>
                  </DropdownMenuTrigger>
                </div>
              )}

              <DropdownMenuContent
                side={sidebarCollapsed ? "right" : "top"}
                align="end"
                sideOffset={8}
                className="w-44 duration-100"
              >
                <DropdownMenuItem
                  onSelect={() => setQuickSheetOpen(true)}
                  className="gap-2.5 py-2 cursor-pointer"
                >
                  <Table2 className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm font-medium">Quick Sheet</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-tour="import-statement"
                  onSelect={() => setImportOpen(true)}
                  className="gap-2.5 py-2 cursor-pointer"
                >
                  <FileUp className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm font-medium">{t("actions.import", appLanguage)}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => setExportExcelOpen(true)}
                  className="gap-2.5 py-2 cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-sm font-medium">Export Excel</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => setQrSyncOpen(true)}
                  className="gap-2.5 py-2 cursor-pointer"
                >
                  <QrCode className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="text-sm font-medium">QR Sync</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {/* ─── Settings / Exit Footer ─── */}
        <div
          className="shrink-0 px-3 py-3 border-t border-sidebar-border flex flex-col gap-1"
        >
          {isSettingsRoute ? (
            <Link
              to="/"
              preload="intent"
              onPointerDown={(e) => {
                if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  setOptimisticPath("/");
                }
              }}
              onClick={(e) => {
                if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  e.preventDefault();
                  navigateDesktopNow("/");
                }
              }}
              title={sidebarCollapsed ? t("actions.close", appLanguage) : undefined}
              className={`w-full flex items-center rounded-md transition-none active:scale-[0.99] text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 ${sidebarCollapsed ? "justify-center h-10 w-10 mx-auto" : "gap-3 px-3 py-2.5"
                }`}
            >
              {isRtl ? <ArrowRight className="shrink-0 h-[18px] w-[18px]" strokeWidth={2} /> : <ArrowLeft className="shrink-0 h-[18px] w-[18px]" strokeWidth={2} />}
              {!sidebarCollapsed && <span className="whitespace-nowrap text-sm font-medium">{t("actions.close", appLanguage)}</span>}
            </Link>
          ) : (
            <Link
              to="/settings"
              preload="intent"
              onPointerDown={(e) => {
                if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  setOptimisticPath("/settings");
                }
              }}
              onClick={(e) => {
                if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  e.preventDefault();
                  navigateDesktopNow("/settings");
                }
              }}
              data-tour="settings"
              title={sidebarCollapsed ? t("nav.settings", appLanguage) : undefined}
              className={`w-full flex items-center rounded-md transition-none active:scale-[0.99] ${sidebarCollapsed ? "justify-center h-10 w-10 mx-auto" : "gap-3 px-3 py-2.5"
                } ${currentPath.startsWith("/settings")
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                  : "text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
                }`}
            >
              <SettingsIcon className="shrink-0 h-[18px] w-[18px]" strokeWidth={2} />
              {!sidebarCollapsed && <span className="whitespace-nowrap text-sm font-medium">{t("nav.settings", appLanguage)}</span>}
            </Link>
          )}
        </div>
      </aside>


      {/* ── Main Content Area ── */}
      <div
        id="main-scroll-container"
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden md:overflow-visible flex flex-col ${isSettingsRoute ? "min-h-0 overflow-hidden" : "md:min-h-screen"
          } transition-[padding] duration-150 ease-out ${IS_ELECTRON
            ? (isRtl
              ? (sidebarCollapsed ? "pr-[72px]" : "pr-[240px]")
              : (sidebarCollapsed ? "pl-[72px]" : "pl-[240px]"))
            : (isRtl
              ? (sidebarCollapsed ? "pr-0 md:pr-[72px]" : "pr-0 md:pr-[240px]")
              : (sidebarCollapsed ? "pl-0 md:pl-[72px]" : "pl-0 md:pl-[240px]"))
          }`}>
        <main className={`flex-1 max-w-7xl 2xl:max-w-[1440px] w-full mx-auto ${isSettingsRoute
          ? "px-0 md:px-10 pt-0 pb-0 md:pt-8 md:pb-10 h-full flex flex-col min-h-0 overflow-hidden"
          : "px-4 sm:px-6 md:px-10 pt-4 md:pt-8 pb-24 md:pb-10"
          }`}>
          {children}
        </main>
      </div>

      {/* ── Mobile bottom nav — 5 items ── */}
      {!isSettingsRoute && (
        <nav className={`shrink-0 relative z-30 border-t border-border bg-card/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] transition-all duration-200 ${IS_ELECTRON ? "hidden" : "md:hidden"} ${isKeyboardVisible ? "hidden" : "block"}`}>
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-around px-2">
            {MOBILE_NAV.map((n) => {
              const Icon = n.icon;
              const active = n.to === "/" ? currentPath === "/" : currentPath.startsWith(n.to);
              const isHome = n.to === "/";

              if (isHome) {
                return (
                  <div key={n.to} className="relative -top-3">
                    <Link
                      to={n.to}
                      preload={false}
                      data-tour="nav-home"
                      title={t("nav.dashboard", appLanguage)}
                      aria-label={t("nav.dashboard", appLanguage)}
                      onPointerDown={(event) => {
                        if (event.pointerType !== "mouse") {
                          event.preventDefault();
                          navigateMobileNow(n.to);
                        }
                      }}
                      onClick={(event) => {
                        event.preventDefault();
                        navigateMobileNow(n.to);
                      }}
                      className={`flex items-center justify-center w-14 h-14 rounded-full shadow-md transition-all duration-200 ${active
                        ? "bg-primary text-primary-foreground border-[3px] border-card"
                        : "bg-card text-primary border-[2.5px] border-primary"
                        }`}
                    >
                      <span className={active ? "nav-icon-active" : ""}>
                        <Icon style={{ width: 24, height: 24 }} />
                      </span>
                    </Link>
                  </div>
                );
              }

              if (n.to === "more") {
                const moreRoutes = ["/goals", "/transactions", "/vat", "/advances", "/transfers"];
                const isMoreActive = moreOpen || moreRoutes.some((route) => currentPath.startsWith(route));
                return (
                  <button
                    key={n.to}
                    data-tour="nav-more"
                    onClick={() => setMoreOpen(true)}
                    className={`flex flex-col items-center justify-center gap-0.5 transition-colors min-w-[56px] px-2 py-1.5 rounded-xl ${isMoreActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-transparent text-muted-foreground hover:bg-muted/30"
                      }`}
                  >
                    <Icon style={{ width: 20, height: 20 }} />
                    <span className="text-[10px] truncate max-w-[64px] text-center leading-tight px-0.5" style={{ fontWeight: isMoreActive ? 600 : 400 }}>{t("nav.more", appLanguage)}</span>
                  </button>
                );
              }

              let mobileTourAttr: string | undefined = undefined;
              if (n.to === "/bills") mobileTourAttr = "nav-budget";
              else if (n.to === "/income") mobileTourAttr = "nav-income";
              else if (n.to === "/expenses") mobileTourAttr = "nav-expenses";

              return (
                <Link
                  key={n.to}
                  to={n.to}
                  data-tour={mobileTourAttr}
                  preload={false}
                  onPointerDown={(event) => {
                    if (event.pointerType !== "mouse") {
                      event.preventDefault();
                      navigateMobileNow(n.to);
                    }
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    navigateMobileNow(n.to);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 transition-colors min-w-[56px] px-2 py-1.5 rounded-xl ${active
                    ? "bg-primary text-primary-foreground"
                    : "bg-transparent text-muted-foreground hover:bg-muted/30"
                    }`}
                >
                  <span className={active ? "nav-icon-active" : ""}>
                    <Icon style={{ width: 20, height: 20 }} />
                  </span>
                  <span className="text-[10px] truncate max-w-[64px] text-center leading-tight px-0.5" style={{ fontWeight: active ? 600 : 400 }}>{t(n.to === "/bills" ? "nav.bills" : n.to === "/income" ? "nav.income" : n.to === "/expenses" ? "nav.expenses" : "nav.dashboard", appLanguage)}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {/* Invisible backdrop to close the inline menu */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-30 md:hidden"
          onClick={() => setMoreOpen(false)}
        />
      )}

      {/* Lightweight, Instant Contextual Menu */}
      <div
        className={`fixed right-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 w-56 bg-card border border-border/60 py-2 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.12)] transition-all duration-200 ease-out origin-bottom-right md:hidden ${moreOpen ? "opacity-100 scale-100 pointer-events-auto translate-y-0" : "opacity-0 scale-95 pointer-events-none translate-y-2"
          }`}
      >
        <div className="px-4 py-2 mb-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{t("nav.moreOptions", appLanguage)}</span>
        </div>
        {[
          { to: "/goals", label: "Goals", icon: Target, tour: "nav-goals" },
          { to: "/transactions", label: t("nav.transactions", appLanguage), icon: ListOrdered, tour: "nav-transactions" },
          { to: "/vat", label: t("nav.vat", appLanguage), icon: Receipt, tour: "nav-vat" },
          { to: "/advances", label: t("nav.advances", appLanguage), icon: HandCoins, tour: "nav-advances" },
          { to: "/transfers", label: t("nav.transfers", appLanguage), icon: ArrowRightLeft, tour: "nav-transfers" },
        ].map(item => (
          <Link
            key={item.to}
            to={item.to}
            data-tour={item.tour}
            preload="intent"
            onClick={(event) => {
              event.preventDefault();
              setMoreOpen(false);
              navigateMobileNow(item.to);
            }}
            className="flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-foreground hover:bg-muted/50 active:bg-muted transition-colors"
          >
            <item.icon className="w-5 h-5 text-primary/80" />
            {item.label}
          </Link>
        ))}
        <div className="my-1 border-t border-border/50" />
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setQrSyncOpen(true);
          }}
          className="w-full flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-foreground hover:bg-muted/50 active:bg-muted transition-colors cursor-pointer"
        >
          <QrCode className="w-5 h-5 text-primary/80" />
          QR Device Sync
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setExportExcelOpen(true);
          }}
          className="w-full flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-foreground hover:bg-muted/50 active:bg-muted transition-colors cursor-pointer"
        >
          <FileSpreadsheet className="w-5 h-5 text-primary/80" />
          Export to Excel
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setUpdateDialogOpen(true);
          }}
          className="w-full flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-foreground hover:bg-muted/50 active:bg-muted transition-colors cursor-pointer"
        >
          <CloudUpload className="w-5 h-5 text-primary/80" />
          Check for Updates
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setImportOpen(true);
          }}
          className="w-full flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-foreground hover:bg-muted/50 active:bg-muted transition-colors cursor-pointer"
        >
          <FileUp className="w-5 h-5 text-primary/80" />
          {t("actions.import", appLanguage)}
        </button>
      </div>

      {/* Mobile FAB — Add transaction (primary, bottom right) */}
      {!isSettingsRoute && (
        <button
          data-tour="add-transaction"
          onMouseDown={startLongPress}
          onMouseUp={cancelLongPress}
          onMouseLeave={cancelLongPress}
          onTouchStart={startLongPress}
          onTouchMove={handleTouchMove}
          onTouchEnd={cancelLongPress}
          onTouchCancel={cancelLongPress}
          onContextMenu={(e) => e.preventDefault()}
          onClick={handleAddTxClick}
          aria-label="Add transaction (long-press for voice)"
          title="Long-press for voice entry"
          className={`fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all duration-200 active:scale-95 md:hidden ${moreOpen || isKeyboardVisible ? "opacity-0 scale-75 pointer-events-none" : "opacity-100 scale-100 pointer-events-auto"
            }`}
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Mobile FAB — Voice Entry (secondary, 1-tap daily capture stacked above Add button) */}
      {!isSettingsRoute && !IS_ELECTRON && (
        <button
          data-tour="voice-entry"
          onClick={() => setVoiceWidgetOpen(true)}
          aria-label="Voice transaction entry"
          title="Tap to log by voice"
          className={`fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground border border-border/70 shadow-md transition-all duration-200 active:scale-95 md:hidden ${moreOpen || isKeyboardVisible ? "opacity-0 scale-75 pointer-events-none" : "opacity-100 scale-100 pointer-events-auto"
            }`}
        >
          <Mic className="h-5 w-5" />
        </button>
      )}




      {/* Command Palette — attached to TitleBar search, managed via search-store */}
      <CommandPalette
        onOpenAddTx={() => setTxOpen(true)}
        onOpenImport={() => setImportOpen(true)}
      />

      {/* Only mount heavy dialogs after the user opens them once. */}
      <Suspense fallback={null}>
        {voiceWidgetOpen && !IS_ELECTRON && (
          <VoiceTransactionWidget
            onParsed={handleVoiceParsed}
            onClose={() => setVoiceWidgetOpen(false)}
          />
        )}
        {txOpen && (
          <TransactionDialog
            open={txOpen}
            onOpenChange={handleTxOpenChange}
            initialVoiceData={voiceData}
          />
        )}
        {importOpen && <ImportDialog open={importOpen} onOpenChange={setImportOpen} />}
        {qrSyncOpen && <QrSyncDialog open={qrSyncOpen} onOpenChange={setQrSyncOpen} />}
        {quickSheetOpen && <QuickLedgerSheetModal open={quickSheetOpen} onOpenChange={setQuickSheetOpen} />}
        {updateDialogOpen && <UpdateCheckDialog open={updateDialogOpen} onOpenChange={setUpdateDialogOpen} />}
        {exportExcelOpen && <ExportExcelModal open={exportExcelOpen} onOpenChange={setExportExcelOpen} />}
        {aiWidgetMounted && <AIAssistantWidget />}
        {tourMounted && <FeatureTour />}
      </Suspense>

      {/* Zero-cost AI Trigger Shell — only downloads the 68KB AI chunk when clicked */}
      {!aiWidgetMounted && (
        <button
          type="button"
          data-tour="ai-assistant"
          onClick={() => setAiWidgetMounted(true)}
          aria-label="Open AI Assistant"
          title="Open AI Financial Assistant (Ctrl+J)"
          className="fixed right-0 bottom-28 md:bottom-12 z-40 flex items-center justify-center w-10 h-10 bg-primary text-primary-foreground shadow-lg rounded-l-xl hover:brightness-110 active:scale-95 transition-transform cursor-pointer"
        >
          <span className="text-sm leading-none">✦</span>
        </button>
      )}
    </div>
  );
}