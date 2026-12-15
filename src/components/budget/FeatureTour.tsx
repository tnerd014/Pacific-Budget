import { useState, useEffect, useCallback, useRef } from "react";
import { 
  Plus, 
  TrendingUp, 
  TrendingDown, 
  Sparkles, 
  FileUp, 
  Building2, 
  Settings as SettingsIcon, 
  X, 
  ArrowRight, 
  ArrowLeft, 
  CheckCircle2,
  Wallet,
  Lock,
  Cloud,
  Monitor,
  HelpCircle,
  HandCoins,
  ArrowRightLeft,
  List,
  Receipt,
  Landmark,
  RotateCcw,
  LayoutDashboard
} from "lucide-react";
import { Button } from "@/components/ui/button";

const IS_ELECTRON = typeof window !== "undefined" && !!(window as any).electronAPI?.isElectron;

export const FEATURE_TOUR_STORAGE_KEY = "pb_feature_tour_completed";
export const SETTINGS_TOUR_STORAGE_KEY = "pb_settings_tour_completed";

export interface TourStep {
  id: string;
  targetSelector: string;
  title: string;
  badge?: string;
  icon: React.ElementType;
  description: React.ReactNode;
  preferredPosition?: "top" | "bottom" | "left" | "right" | "auto";
}

// All step definitions — content lives here once, order is derived per device below
const STEP_DEFS: Record<string, TourStep> = {
  "nav-home": {
    id: "nav-home",
    targetSelector: '[data-tour="nav-home"]',
    title: "Dashboard",
    badge: "Home",
    icon: LayoutDashboard,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Your financial command centre — cashflow, income vs. expenses, and monthly summaries at a glance.
      </p>
    ),
  },
  "nav-budget": {
    id: "nav-budget",
    targetSelector: '[data-tour="nav-budget"]',
    title: "Budgets",
    badge: "Planning",
    icon: Wallet,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Set monthly budget caps and track recurring planned bills so you never miss a payment.
      </p>
    ),
  },
  "nav-income": {
    id: "nav-income",
    targetSelector: '[data-tour="nav-income"]',
    title: "Income Tracking",
    badge: "Revenue",
    icon: TrendingUp,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        View and manage all revenue streams, client payments, and monthly earnings in one place.
      </p>
    ),
  },
  "nav-expenses": {
    id: "nav-expenses",
    targetSelector: '[data-tour="nav-expenses"]',
    title: "Expenses & Receipts",
    badge: "Spending",
    icon: TrendingDown,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Track outgoing spending, attach receipt scans, and analyze expense category breakdowns.
      </p>
    ),
  },
  "nav-advances": {
    id: "nav-advances",
    targetSelector: '[data-tour="nav-advances"]',
    title: "Advances & Debts",
    badge: "Loans",
    icon: HandCoins,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Track money lent to others and corporate expenses awaiting reimbursement.
      </p>
    ),
  },
  "nav-transfers": {
    id: "nav-transfers",
    targetSelector: '[data-tour="nav-transfers"]',
    title: "Account Transfers",
    badge: "Internal Moves",
    icon: ArrowRightLeft,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Move money safely between your own accounts without inflating income or expense totals.
      </p>
    ),
  },
  "nav-transactions": {
    id: "nav-transactions",
    targetSelector: '[data-tour="nav-transactions"]',
    title: "Transactions Ledger",
    badge: "Full Log",
    icon: List,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Search, filter, export, and bulk-edit your full financial transaction history.
      </p>
    ),
  },
  "nav-vat": {
    id: "nav-vat",
    targetSelector: '[data-tour="nav-vat"]',
    title: "VAT Reconciliation",
    badge: "Tax Manager",
    icon: Receipt,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Reconcile Value Added Tax (VAT) collected on income vs. VAT remitted on expenses.
      </p>
    ),
  },
  "add-transaction": {
    id: "add-transaction",
    targetSelector: '[data-tour="add-transaction"]',
    title: "Add Transaction & Voice",
    badge: "Quick Entry",
    icon: Plus,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Tap once to add transactions manually, or long-press (0.6s) to log income and expenses hands-free using AI Voice.
      </p>
    ),
  },
  "import-statement": {
    id: "import-statement",
    targetSelector: '[data-tour="import-statement"]',
    title: "Bank Statement Import",
    badge: "Automation",
    icon: FileUp,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Upload bank CSV or Excel statements to auto-categorize hundreds of transactions in seconds.
      </p>
    ),
  },
  "workspace-switcher": {
    id: "workspace-switcher",
    targetSelector: '[data-tour="workspace-switcher"]',
    title: "Workspaces & Accounts",
    badge: "Accounts",
    icon: Building2,
    preferredPosition: "bottom",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Isolate personal, business, or side-hustle finances with independent workspaces.
      </p>
    ),
  },
  "ai-assistant": {
    id: "ai-assistant",
    targetSelector: '[data-tour="ai-assistant"]',
    title: "AI Financial Assistant",
    badge: "Smart AI",
    icon: Sparkles,
    preferredPosition: "left",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Your AI copilot. Ask spending questions or query past transactions using natural language.
      </p>
    ),
  },
  "settings": {
    id: "settings",
    targetSelector: '[data-tour="settings"]',
    title: "Settings & Config",
    badge: "Setup",
    icon: SettingsIcon,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Configure currency, PIN lock, custom categories, themes, and Google Drive cloud sync.
      </p>
    ),
  },
};

const s = (id: string) => STEP_DEFS[id];

// Desktop: follows sidebar top-to-bottom (nav items → action zone → workspace → AI → settings)
export const MAIN_TOUR_STEPS_DESKTOP: TourStep[] = [
  s("nav-home"),
  s("nav-budget"),
  s("nav-income"),
  s("nav-expenses"),
  s("nav-advances"),
  s("nav-transfers"),
  s("nav-transactions"),
  s("nav-vat"),
  s("add-transaction"),
  s("import-statement"),
  s("workspace-switcher"),
  s("ai-assistant"),
  s("settings"),
];

// Mobile: features first (FABs → AI → header buttons),
// then MOBILE_NAV left-to-right (Budget | Income | Home | Expenses)
// then More menu top-to-bottom (Transactions | VAT | Advances | Transfers)
export const MAIN_TOUR_STEPS_MOBILE: TourStep[] = [
  s("add-transaction"),
  s("import-statement"),
  s("ai-assistant"),
  s("workspace-switcher"),
  s("settings"),
  s("nav-budget"),
  s("nav-income"),
  s("nav-home"),
  s("nav-expenses"),
  s("nav-transactions"),
  s("nav-vat"),
  s("nav-advances"),
  s("nav-transfers"),
];

// Keep a default export for backward-compat (e.g. help panel replay)
export const MAIN_TOUR_STEPS = MAIN_TOUR_STEPS_DESKTOP;

export const SETTINGS_TOUR_STEPS: TourStep[] = [
  {
    id: "settings-budgets",
    targetSelector: '[data-tour="settings-tab-budgets"]',
    title: "Budgets & Currency",
    badge: "Targets",
    icon: Wallet,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Set target income & expense caps, default currency symbol, and monthly budget limits.
      </p>
    ),
  },
  {
    id: "settings-categories",
    targetSelector: '[data-tour="settings-tab-categories"]',
    title: "Category Setup",
    badge: "Organization",
    icon: Wallet,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Add, rename, or delete income, expense, transfer, and advance categories.
      </p>
    ),
  },
  {
    id: "settings-security",
    targetSelector: '[data-tour="settings-tab-security"]',
    title: "Security & App Lock",
    badge: "Privacy",
    icon: Lock,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Protect your data with a 4-digit PIN code and biometric fingerprint unlock.
      </p>
    ),
  },
  {
    id: "settings-sources",
    targetSelector: '[data-tour="settings-tab-sources"]',
    title: "Payment Sources",
    badge: "Banks & Cards",
    icon: Landmark,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Manage bank accounts, credit cards, mobile wallets, and cash channels.
      </p>
    ),
  },
  {
    id: "settings-cloud",
    targetSelector: '[data-tour="settings-tab-cloud"]',
    title: "Google Drive Sync",
    badge: "Cloud Backup",
    icon: Cloud,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Connect Google Drive for private 1-click cloud backups and cross-device sync.
      </p>
    ),
  },
  {
    id: "settings-ai",
    targetSelector: '[data-tour="settings-tab-ai"]',
    title: "AI Models & Keys",
    badge: "Smart AI",
    icon: Sparkles,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        {IS_ELECTRON
          ? "Configure AI keys (Grok, OpenAI, Gemini, Groq) and model choices."
          : "Configure AI keys (Grok, OpenAI, Gemini, Groq), model choices, and voice settings."}
      </p>
    ),
  },
  {
    id: "settings-display",
    targetSelector: '[data-tour="settings-tab-display"]',
    title: "Display & Themes",
    badge: "Aesthetics",
    icon: Monitor,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Customize light or dark mode, date display formats, and color theme palettes.
      </p>
    ),
  },
  {
    id: "settings-language",
    targetSelector: '[data-tour="settings-tab-language"]',
    title: "Language",
    badge: "Locale",
    icon: HelpCircle,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Set your preferred display language and regional number formatting.
      </p>
    ),
  },
  {
    id: "settings-help",
    targetSelector: '[data-tour="settings-tab-help"]',
    title: "Help & Replay",
    badge: "Support",
    icon: HelpCircle,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Access guides, cashflow explanations, and replay tours anytime.
      </p>
    ),
  },
  {
    id: "settings-reset",
    targetSelector: '[data-tour="settings-tab-reset"]',
    title: "Data Reset",
    badge: "Data Control",
    icon: RotateCcw,
    preferredPosition: "right",
    description: (
      <p className="text-xs text-muted-foreground leading-relaxed">
        Perform selective data resets — wipe transaction logs or restore default categories.
      </p>
    ),
  },
];

// Helpers to manually dispatch tour launch events
export function startFeatureTour() {
  window.dispatchEvent(new CustomEvent("pb-start-feature-tour"));
}

export function startSettingsTour() {
  window.dispatchEvent(new CustomEvent("pb-start-settings-tour"));
}

// Helper to reliably find the visible element matching selector (filtering out hidden sidebar elements)
function getTourTargetElement(selector: string): HTMLElement | null {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
  if (elements.length === 0) return null;

  const visible = elements.filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    return true;
  });

  return visible[0] || elements[0] || null;
}

export function FeatureTour() {
  const [active, setActive] = useState(false);
  const [tourMode, setTourMode] = useState<"main" | "settings">("main");
  const [tourDevice, setTourDevice] = useState<"mobile" | "desktop">("desktop");
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Listen for launch events & auto-start on first launch
  useEffect(() => {
    const handleStartMain = () => {
      const device = window.innerWidth < 768 ? "mobile" : "desktop";
      setTourDevice(device);
      setTourMode("main");
      setCurrentStepIndex(0);
      setActive(true);
    };

    const handleStartSettings = () => {
      const device = window.innerWidth < 768 ? "mobile" : "desktop";
      setTourDevice(device);
      setTourMode("settings");
      setCurrentStepIndex(0);
      setActive(true);
    };

    window.addEventListener("pb-start-feature-tour", handleStartMain);
    window.addEventListener("pb-start-settings-tour", handleStartSettings);

    // Auto trigger only after onboarding has been completed/dismissed.
    // (When onboarding is dismissed it calls startFeatureTour() itself, so we
    // must never overlap the tour on top of the onboarding modal.)
    const completed = localStorage.getItem(FEATURE_TOUR_STORAGE_KEY);
    const onboardingSeen = localStorage.getItem("pb_onboarding_seen");
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!completed && onboardingSeen) {
      timer = setTimeout(() => {
        const device = window.innerWidth < 768 ? "mobile" : "desktop";
        setTourDevice(device);
        setTourMode("main");
        setActive(true);
      }, 1200);
    }

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("pb-start-feature-tour", handleStartMain);
      window.removeEventListener("pb-start-settings-tour", handleStartSettings);
    };
  }, []);

  const stepsList =
    tourMode === "settings"
      ? SETTINGS_TOUR_STEPS
      : tourDevice === "mobile"
        ? MAIN_TOUR_STEPS_MOBILE
        : MAIN_TOUR_STEPS_DESKTOP;
  const currentStep = stepsList[currentStepIndex];

  // Update target element rectangle
  const updateTargetRect = useCallback(() => {
    if (!active || !currentStep) return;

    const isMobile = window.innerWidth < 768;
    const needsMoreOpen = ["nav-transactions", "nav-vat", "nav-advances", "nav-transfers"].includes(currentStep.id);
    const isFabStep = ["add-transaction", "import-statement"].includes(currentStep.id);

    // Auto-open or close mobile "More Options" menu depending on current step
    if (isMobile) {
      if (needsMoreOpen) {
        window.dispatchEvent(new CustomEvent("pb-open-mobile-more"));
      } else {
        window.dispatchEvent(new CustomEvent("pb-close-mobile-more"));
      }
    }

    // For menu or FAB transitions, wait for CSS transition (200ms) before measuring
    const measureDelay = isMobile && (needsMoreOpen || isFabStep) ? 250 : 0;

    const doMeasure = () => {
      const el = getTourTargetElement(currentStep.targetSelector);

      if (el) {
        const r = el.getBoundingClientRect();
        const inViewVertically = 
          r.top >= 0 &&
          r.bottom <= (window.innerHeight || document.documentElement.clientHeight);
        const inViewHorizontally =
          r.left >= 0 &&
          r.right <= (window.innerWidth || document.documentElement.clientWidth);

        if (!inViewVertically || !inViewHorizontally) {
          el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
          setTimeout(() => {
            if (el) setRect(el.getBoundingClientRect());
          }, 300);
        } else {
          setRect(r);
        }
      } else {
        setRect(null);
      }
    };

    if (measureDelay > 0) {
      setTimeout(doMeasure, measureDelay);
    } else {
      doMeasure();
    }
  }, [active, currentStep]);

  // Recalculate position on step change, resize, scroll
  useEffect(() => {
    if (!active) return;

    updateTargetRect();
    // Settings tour tabs may need extra time for the page + horizontal scroll to settle
    const secondPassDelay = tourMode === "settings" ? 350 : 80;
    const timer = setTimeout(updateTargetRect, secondPassDelay);

    const handleResizeOrScroll = () => {
      requestAnimationFrame(updateTargetRect);
    };

    window.addEventListener("resize", handleResizeOrScroll);
    window.addEventListener("scroll", handleResizeOrScroll, true);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", handleResizeOrScroll);
      window.removeEventListener("scroll", handleResizeOrScroll, true);
    };
  }, [active, currentStepIndex, tourMode, updateTargetRect]);


  // Keyboard navigation (Esc to skip, Left/Right arrows to navigate)
  useEffect(() => {
    if (!active) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismissTour();
      } else if (e.key === "ArrowRight") {
        nextStep();
      } else if (e.key === "ArrowLeft") {
        prevStep();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, currentStepIndex, tourMode]);

  const dismissTour = () => {
    window.dispatchEvent(new CustomEvent("pb-close-mobile-more"));
    if (tourMode === "main") {
      localStorage.setItem(FEATURE_TOUR_STORAGE_KEY, "true");
    } else {
      localStorage.setItem(SETTINGS_TOUR_STORAGE_KEY, "true");
    }
    setActive(false);
  };

  const nextStep = () => {
    if (currentStepIndex < stepsList.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      // Last step of main tour → transition to Settings tour
      window.dispatchEvent(new CustomEvent("pb-close-mobile-more"));
      if (tourMode === "main") {
        localStorage.setItem(FEATURE_TOUR_STORAGE_KEY, "true");
        // Navigate to /settings first, then start settings tour — works on both mobile & desktop
        setActive(false);
        window.dispatchEvent(new CustomEvent("pb-navigate-settings"));
        setTimeout(() => {
          startSettingsTour();
        }, 600);
      } else {
        localStorage.setItem(SETTINGS_TOUR_STORAGE_KEY, "true");
        setActive(false);
      }
    }
  };

  const prevStep = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  if (!active || !currentStep) return null;

  // Calculate popover coordinates relative to viewport
  const padding = 6;
  const targetTop = rect ? rect.top - padding : window.innerHeight / 2 - 100;
  const targetLeft = rect ? rect.left - padding : window.innerWidth / 2 - 150;
  const targetWidth = rect ? rect.width + padding * 2 : 300;
  const targetHeight = rect ? rect.height + padding * 2 : 100;

  // Popover positioning logic
  let popoverStyle: React.CSSProperties = {};
  const isMobile = window.innerWidth < 768;

  if (isMobile) {
    if (rect) {
      const isTargetInBottomHalf = rect.top > window.innerHeight / 2;

      if (isTargetInBottomHalf) {
        // Target is at bottom of screen (e.g. bottom nav, FABs, contextual menu)
        // Position card near top of viewport below header so target remains 100% visible
        popoverStyle = {
          position: "fixed",
          top: "calc(env(safe-area-inset-top, 0px) + 72px)",
          left: "12px",
          right: "12px",
          maxWidth: "calc(100vw - 24px)",
          margin: "0 auto",
          zIndex: 10002,
        };
      } else {
        // Target is at top of screen (e.g. header buttons, top workspace switcher)
        // Position card near bottom of viewport above bottom nav bar
        popoverStyle = {
          position: "fixed",
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 80px)",
          left: "12px",
          right: "12px",
          maxWidth: "calc(100vw - 24px)",
          margin: "0 auto",
          zIndex: 10002,
        };
      }
    } else {
      // Fallback positioning if rect is null
      popoverStyle = {
        position: "fixed",
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 80px)",
        left: "12px",
        right: "12px",
        maxWidth: "calc(100vw - 24px)",
        margin: "0 auto",
        zIndex: 10002,
      };
    }
  } else {
    const popoverWidth = 340;
    const pos = currentStep.preferredPosition || "right";

    if (pos === "right" && targetLeft + targetWidth + popoverWidth + 20 < window.innerWidth) {
      popoverStyle = {
        position: "fixed",
        top: Math.max(16, Math.min(targetTop, window.innerHeight - 260)),
        left: targetLeft + targetWidth + 16,
        width: popoverWidth,
        zIndex: 10002,
      };
    } else if (pos === "left" && targetLeft - popoverWidth - 16 > 0) {
      popoverStyle = {
        position: "fixed",
        top: Math.max(16, Math.min(targetTop, window.innerHeight - 260)),
        left: targetLeft - popoverWidth - 16,
        width: popoverWidth,
        zIndex: 10002,
      };
    } else if (pos === "bottom" && targetTop + targetHeight + 200 < window.innerHeight) {
      popoverStyle = {
        position: "fixed",
        top: targetTop + targetHeight + 16,
        left: Math.max(16, Math.min(targetLeft, window.innerWidth - popoverWidth - 20)),
        width: popoverWidth,
        zIndex: 10002,
      };
    } else {
      popoverStyle = {
        position: "fixed",
        top: targetTop > window.innerHeight / 2 ? targetTop - 200 : targetTop + targetHeight + 16,
        left: Math.max(16, Math.min(targetLeft, window.innerWidth - popoverWidth - 20)),
        width: popoverWidth,
        zIndex: 10002,
      };
    }
  }

  const IconComp = currentStep.icon;

  const isCircular = rect && (
    ["add-transaction", "import-statement", "workspace-switcher", "settings", "ai-assistant"].includes(currentStep.id) ||
    Math.abs(rect.width - rect.height) < 16
  );
  const borderRadius = isCircular ? Math.min(targetWidth, targetHeight) / 2 : 10;

  return (
    <>
      {/* Dynamic SVG path mask for backdrop spotlight effect */}
      <div 
        className="fixed inset-0 z-[10000] pointer-events-auto transition-all duration-300 ease-out"
        onClick={nextStep}
      >
        <svg className="w-full h-full">
          <defs>
            <mask id="feature-tour-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              {rect && (
                <rect
                  x={targetLeft}
                  y={targetTop}
                  width={targetWidth}
                  height={targetHeight}
                  rx={borderRadius}
                  ry={borderRadius}
                  fill="black"
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="rgba(5, 15, 25, 0.65)"
            mask="url(#feature-tour-mask)"
          />
        </svg>
      </div>

      {/* Animated glowing border ring around the spotlight target element */}
      {rect && (
        <div
          className={`fixed z-[10001] pointer-events-none transition-all duration-300 ease-out ring-2 ring-primary shadow-[0_0_20px_rgba(82,203,185,0.6)] animate-pulse ${
            isCircular ? "rounded-full" : "rounded-xl"
          }`}
          style={{
            top: targetTop,
            left: targetLeft,
            width: targetWidth,
            height: targetHeight,
          }}
        />
      )}

      {/* Tour Info Card with Integrated Glassmorphic Navigation */}
      <div
        ref={popoverRef}
        style={popoverStyle}
        className="bg-card/85 dark:bg-card/80 backdrop-blur-xl text-card-foreground border border-border/70 rounded-2xl shadow-2xl p-4 animate-in fade-in-50 zoom-in-95 duration-200 select-none overflow-hidden space-y-3"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0 border border-primary/25 shadow-sm">
              <IconComp className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="text-xs font-bold text-foreground truncate">{currentStep.title}</h4>
                {currentStep.badge && (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/20 tracking-wide uppercase">
                    {currentStep.badge}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-bold text-muted-foreground/80 tabular-nums bg-muted/50 px-2 py-0.5 rounded-full border border-border/40">
              {currentStepIndex + 1}/{stepsList.length}
            </span>
            <button
              onClick={dismissTour}
              className="text-muted-foreground hover:text-foreground p-1 rounded-full hover:bg-muted/60 transition-colors"
              title="Skip Tour"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Description */}
        <div className="text-xs text-muted-foreground leading-relaxed">
          {currentStep.description}
        </div>

        {/* Integrated Navigation Footer */}
        <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={prevStep}
              disabled={currentStepIndex === 0}
              className="h-7 w-7 p-0 rounded-full disabled:opacity-20 hover:bg-muted/60"
              title="Back"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
            {/* Progress dots */}
            <div className="flex gap-1 items-center px-1">
              {stepsList.map((_, idx) => (
                <div
                  key={idx}
                  className={`rounded-full transition-all duration-250 ${
                    idx === currentStepIndex
                      ? "w-4 h-1.5 bg-primary"
                      : idx < currentStepIndex
                      ? "w-1.5 h-1.5 bg-primary/40"
                      : "w-1.5 h-1.5 bg-muted-foreground/25"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Next / Done Button */}
          <Button
            size="sm"
            onClick={nextStep}
            className="h-7.5 px-3.5 text-[11px] gap-1.5 font-bold rounded-full bg-primary text-primary-foreground hover:bg-primary/90 shadow-md transition-all active:scale-95"
          >
            {currentStepIndex === stepsList.length - 1 ? (
              tourMode === "main" ? (
                <>Settings <ArrowRight className="h-3.5 w-3.5" /></>
              ) : (
                <>Done <CheckCircle2 className="h-3.5 w-3.5" /></>
              )
            ) : (
              <>Next <ArrowRight className="h-3.5 w-3.5" /></>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}
