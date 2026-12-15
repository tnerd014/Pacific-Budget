import { useEffect, useState, useMemo, useCallback, useRef, memo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel, SelectSeparator } from "@/components/ui/select";
import { X, Plus, Cloud, Eye, EyeOff, Sparkles, CheckCircle2, AlertCircle, Lock, Trash2, CalendarDays, RotateCcw, Wallet, TrendingUp, TrendingDown, Landmark, Monitor, HelpCircle, ArrowDownRight, Pencil, Star, Volume2, Settings as SettingsIcon, Globe, BookOpen, Sliders, RefreshCw, ChevronDown, Check } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { budgetActions, useBudget, type TxType, formatMoney } from "@/lib/budget-store";
import { useWorkspaces } from "@/lib/workspace-store";
import { CloudSyncPanel } from "./CloudSyncPanel";
import { DisplayPanel } from "./settings/DisplayPanel";
import { SecurityPanel } from "./settings/SecurityPanel";
import { HelpPanel } from "./settings/HelpPanel";
import { OfflineAiPanel } from "./settings/OfflineAiPanel";
import { testApiKey, detectProvider, fetchAvailableModels, getModelBadge, getModelDisplayName, isInvalidOrDecommissioned } from "@/lib/ai-parser";
import { getUnifiedVoices, speakUnifiedText, type UnifiedVoice } from "@/lib/tts-helper";
import { CLOUD_VOICE_OPTIONS, type CloudAiVoice } from "@/lib/ai-tts";
import { Switch } from "@/components/ui/switch";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { hashPin } from "@/lib/utils";
import { MONTHS } from "@/lib/budget-defaults";
import { DATE_DISPLAY_FORMAT_OPTIONS } from "@/lib/date-format";
import { SUPPORTED_LANGUAGES, SYSTEM_LANGUAGE_OPTION, getLanguageOption, t, getLocalizedMonth, formatCategoryName } from "@/lib/i18n";
import { useNavigate, useBlocker, useRouterState } from "@tanstack/react-router";
import { generateUUID } from "@/lib/uuid";
import { SETTINGS_TABS, getSettingsTabLabel } from "@/lib/settings-constants";
import { startFeatureTour, startSettingsTour } from "@/components/budget/FeatureTour";
import { PaywallModal } from "./PaywallModal";

const IS_ELECTRON = typeof window !== "undefined" && !!(window as any).electronAPI?.isElectron;

export function SettingsPage() {
  const navigate = useNavigate();
  const routerState = useRouterState();
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const monthlyIncomeBudget = useBudget((s) => s.monthlyIncomeBudget);
  const monthlyExpenseBudget = useBudget((s) => s.monthlyExpenseBudget);
  const vatRate = useBudget((s) => s.vatRate);
  const currencyState = useBudget((s) => s.currency);

  const [income, setIncome] = useState(String(monthlyIncomeBudget));
  const [expense, setExpense] = useState(String(monthlyExpenseBudget));
  const [vat, setVat] = useState(String((vatRate * 100).toFixed(2)));
  const [currency, setCurrency] = useState(currencyState);

  const searchTab = useMemo(() => {
    const params = new URLSearchParams(routerState.location.search);
    const val = params.get("tab");
    return (SETTINGS_TABS.some((t) => t.value === val) ? val : "budgets") as string;
  }, [routerState.location.search]);

  const [tab, setTabState] = useState<string>(searchTab);

  useEffect(() => {
    setTabState(searchTab);
  }, [searchTab]);

  const handleTabChange = useCallback((newTab: string) => {
    setTabState(newTab);
    requestAnimationFrame(() => {
      navigate({ to: "/settings", search: { tab: newTab } as any, replace: true });
    });
  }, [navigate]);

  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);

  const isDirty = useMemo(() => {
    return (
      income !== String(monthlyIncomeBudget) ||
      expense !== String(monthlyExpenseBudget) ||
      vat !== String((vatRate * 100).toFixed(2)) ||
      currency !== currencyState
    );
  }, [income, expense, vat, currency, monthlyIncomeBudget, monthlyExpenseBudget, vatRate, currencyState]);

  const revert = useCallback(() => {
    setIncome(String(monthlyIncomeBudget));
    setExpense(String(monthlyExpenseBudget));
    setVat(String((vatRate * 100).toFixed(2)));
    setCurrency(currencyState);
  }, [monthlyIncomeBudget, monthlyExpenseBudget, vatRate, currencyState]);

  const blocker = useBlocker({
    shouldBlockFn: () => isDirty,
    withResolver: true,
  });

  // Prompt native browser confirmation on tab refresh or tab close when dirty
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const activeTab = SETTINGS_TABS.find((t) => t.value === tab) ?? SETTINGS_TABS[0];

  useEffect(() => {
    setIncome(String(monthlyIncomeBudget));
    setExpense(String(monthlyExpenseBudget));
    setVat(String((vatRate * 100).toFixed(2)));
    setCurrency(currencyState);
  }, [monthlyIncomeBudget, monthlyExpenseBudget, vatRate, currencyState]);

  const save = useCallback((andNavigate = true) => {
    const inc = parseFloat(income) || 0;
    const exp = parseFloat(expense) || 0;
    const vatRateNum = (parseFloat(vat) || 0) / 100;
    
    if (inc < 0 || exp < 0 || vatRateNum < 0) {
      toast.error("Budget and VAT rate cannot be negative.");
      return false;
    }
    
    budgetActions.setBudgets(inc, exp);
    budgetActions.setVatRate(vatRateNum);
    budgetActions.setCurrency(currency || "$");
    toast.success("Settings saved successfully");
    if (andNavigate) {
      navigate({ to: "/" });
    }
    return true;
  }, [income, expense, vat, currency, navigate]);

  const cancel = () => {
    if (isDirty) {
      revert();
    }
    navigate({ to: "/" });
  };

  const IS_ELECTRON = !!window.electronAPI?.isElectron;

  return (
    <div className="flex-1 h-full w-full flex flex-col min-h-0 overflow-hidden bg-background">
      {/* ── Page Header & Mobile Category Tabs (Immovable Top Boundary) ── */}
      <div className="shrink-0 bg-card border-b border-border/60 px-3 pt-2 pb-2 md:pt-2 md:pb-4 md:-mx-10 md:px-10 flex flex-col md:flex-row md:items-end gap-2 md:gap-4 justify-between z-10">
        {!hidePageHeadings && (
          <div className="hidden md:block">
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("settings.title", appLanguage)}</h2>
            <p className="text-muted-foreground mt-1 text-sm md:text-base">
              {t("settings.desc", appLanguage)}
            </p>
          </div>
        )}
        {/* Desktop-only top action buttons */}
        <div className="hidden md:flex items-center justify-end gap-2 w-full md:w-auto">
          <Button variant="ghost" onClick={cancel}>{t("actions.cancel", appLanguage)}</Button>
          <Button onClick={() => save(true)}>{t("actions.saveChanges", appLanguage)}</Button>
        </div>

        {/* Mobile & Tablet (< md:): Pinned horizontal scrollable pill tab bar directly below header */}
        <div className="md:hidden overflow-x-auto hide-scrollbar flex items-center gap-1.5 py-0.5 shrink-0">
          {SETTINGS_TABS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              data-tour={`settings-tab-${value}`}
              onClick={() => handleTabChange(value)}
              className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                tab === value
                  ? value === "reset"
                    ? "bg-destructive text-destructive-foreground border-destructive shadow-sm"
                    : "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-secondary/40 text-muted-foreground border-border/50 hover:bg-secondary/70"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="whitespace-nowrap">{getSettingsTabLabel(value, appLanguage)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Middle Scrollable Body (Strictly bounded between Top Tabs and Bottom Bar) ── */}
      <div className="flex-1 min-h-0 flex flex-col bg-background sm:p-6 overflow-hidden">
        <Tabs value={tab} onValueChange={handleTabChange} className="flex-1 flex h-full flex-col sm:flex-row gap-4 sm:gap-6 min-h-0">

              {/* Tab panels */}
              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-0 pt-3 pb-3 sm:pt-1">
                  <TabsContent value="budgets" className="mt-0">
                    <BudgetsPanel
                      income={income}
                      setIncome={setIncome}
                      expense={expense}
                      setExpense={setExpense}
                      vat={vat}
                      setVat={setVat}
                      currency={currency}
                      setCurrency={setCurrency}
                    />
                  </TabsContent>
                  <TabsContent value="categories" className="mt-0"><CategoryEditor /></TabsContent>
                  <TabsContent value="sources" className="mt-0"><SourceEditor /></TabsContent>
                  <TabsContent value="security" className="mt-0"><SecurityPanel /></TabsContent>
                  <TabsContent value="cloud" className="mt-0"><CloudSyncPanel /></TabsContent>
                  <TabsContent value="ai" className="mt-0"><AiPanel /></TabsContent>
                  <TabsContent value="display" className="mt-0"><DisplayPanel /></TabsContent>
                  <TabsContent value="language" className="mt-0"><LanguagePanel /></TabsContent>
                  <TabsContent value="help" className="mt-0"><HelpPanel /></TabsContent>
                  <TabsContent value="reset" className="mt-0"><ResetPanel onClose={() => navigate({ to: "/" })} /></TabsContent>
                </div>
              </div>

            </Tabs>
      </div>

      {/* ── Mobile Pinned Bottom Actions Bar (Immovable Bottom Boundary) ── */}
      <div className="md:hidden shrink-0 bg-card border-t border-border/80 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3 shadow-xl z-10">
        <Button variant="outline" size="sm" onClick={cancel} className="flex-1 rounded-xl text-xs font-semibold h-11">
          {t("actions.cancel", appLanguage)}
        </Button>
        <Button size="sm" onClick={() => save(true)} className="flex-1 rounded-xl text-xs font-bold bg-primary text-primary-foreground h-11 shadow-sm">
          {t("actions.saveChanges", appLanguage)}
        </Button>
      </div>



      {/* ── Unsaved Changes Navigation Confirmation Dialog ── */}
      <AlertDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.status === "blocked") {
            blocker.reset?.();
          }
        }}
      >
        <AlertDialogContent className="max-w-md rounded-2xl p-6 shadow-2xl border-border bg-card">
          <AlertDialogHeader>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <AlertDialogTitle className="text-base font-bold text-foreground">
                  {t("dialogs.unsavedChangesTitle", appLanguage)}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
                  {t("dialogs.unsavedChangesDesc", appLanguage)}
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>

          <AlertDialogFooter className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-xl text-xs font-medium"
              onClick={() => blocker.reset?.()}
            >
              {t("dialogs.keepEditing", appLanguage)}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-xs font-medium border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => {
                revert();
                blocker.proceed?.();
              }}
            >
              {t("dialogs.discard", appLanguage)}
            </Button>
            <Button
              size="sm"
              className="rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => {
                if (save(false)) {
                  blocker.proceed?.();
                }
              }}
            >
              {t("dialogs.saveAndLeave", appLanguage)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Common world currencies ─────────────────────────────────────────────────
const WORLD_CURRENCIES = [
  { symbol: "$",  label: "USD – US Dollar" },
  { symbol: "€",  label: "EUR – Euro" },
  { symbol: "£",  label: "GBP – British Pound" },
  { symbol: "¥",  label: "JPY – Japanese Yen" },
  { symbol: "₦",  label: "NGN – Nigerian Naira" },
  { symbol: "₹",  label: "INR – Indian Rupee" },
  { symbol: "₽",  label: "RUB – Russian Ruble" },
  { symbol: "R",  label: "ZAR – South African Rand" },
  { symbol: "CA$", label: "CAD – Canadian Dollar" },
  { symbol: "A$", label: "AUD – Australian Dollar" },
  { symbol: "CHF", label: "CHF – Swiss Franc" },
  { symbol: "kr", label: "SEK – Swedish Krona" },
  { symbol: "kr", label: "NOK – Norwegian Krone" },
  { symbol: "kr", label: "DKK – Danish Krone" },
  { symbol: "د.إ", label: "AED – UAE Dirham" },
  { symbol: "﷼",  label: "SAR – Saudi Riyal" },
  { symbol: "₺",  label: "TRY – Turkish Lira" },
  { symbol: "₩",  label: "KRW – South Korean Won" },
  { symbol: "₱",  label: "PHP – Philippine Peso" },
  { symbol: "₴",  label: "UAH – Ukrainian Hryvnia" },
  { symbol: "Br", label: "ETB – Ethiopian Birr" },
  { symbol: "GH₵", label: "GHS – Ghanaian Cedi" },
  { symbol: "KSh", label: "KES – Kenyan Shilling" },
  { symbol: "UGX", label: "UGX – Ugandan Shilling" },
  { symbol: "TZS", label: "TZS – Tanzanian Shilling" },
  { symbol: "MX$", label: "MXN – Mexican Peso" },
  { symbol: "R$", label: "BRL – Brazilian Real" },
  { symbol: "COP", label: "COP – Colombian Peso" },
  { symbol: "S/.", label: "PEN – Peruvian Sol" },
  { symbol: "Rp", label: "IDR – Indonesian Rupiah" },
  { symbol: "RM", label: "MYR – Malaysian Ringgit" },
  { symbol: "฿",  label: "THB – Thai Baht" },
  { symbol: "₫",  label: "VND – Vietnamese Dong" },
  { symbol: "NZ$", label: "NZD – New Zealand Dollar" },
  { symbol: "zł", label: "PLN – Polish Złoty" },
  { symbol: "Kč", label: "CZK – Czech Koruna" },
  { symbol: "Ft", label: "HUF – Hungarian Forint" },
  { symbol: "lei", label: "RON – Romanian Leu" },
  { symbol: "лв", label: "BGN – Bulgarian Lev" },
  { symbol: "HK$", label: "HKD – Hong Kong Dollar" },
  { symbol: "CN¥", label: "CNY – Chinese Yuan" },
  { symbol: "₸",  label: "KZT – Kazakhstani Tenge" },
  { symbol: "֏",  label: "AMD – Armenian Dram" },
  { symbol: "₾",  label: "GEL – Georgian Lari" },
  { symbol: "৳",  label: "BDT – Bangladeshi Taka" },
  { symbol: "රු", label: "LKR – Sri Lankan Rupee" },
  { symbol: "Af", label: "AFN – Afghan Afghani" },
  { symbol: "MAD", label: "MAD – Moroccan Dirham" },
  { symbol: "EGP", label: "EGP – Egyptian Pound" },
  { symbol: "XOF", label: "XOF – CFA Franc (W. Africa)" },
];

// ── InfoHint: mobile-collapsible helper text ─────────────────────────────
// Usage: wrap your heading + <InfoHint> in a flex row so the icon sits inline.
function InfoHint({ text }: { text: string }) {
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const [open, setOpen] = useState(false);
  if (hideSettingsDescriptions) return null;
  return (
    <>
      {/* Icon — always rendered, visible on both mobile and desktop */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="md:hidden shrink-0 rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        aria-label={open ? "Hide info" : "Show info"}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {/* Expanded text: always visible on md+, toggleable on mobile */}
      <p className={`text-xs text-muted-foreground mt-1 mb-2 hidden md:block`}>{text}</p>
      {open && (
        <p className="text-xs text-muted-foreground mt-1 mb-2 md:hidden leading-relaxed">{text}</p>
      )}
    </>
  );
}

// ── CurrencyCombobox ────────────────────────────────────────────────────────
function CurrencyCombobox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleSelect = (symbol: string) => {
    onChange(symbol);
    setOpen(false);
    setCustomInput("");
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCustomInput(e.target.value);
    if (!open) setOpen(true);
  };

  // Filter currencies based on custom input
  const filtered = customInput
    ? WORLD_CURRENCIES.filter(
        (c) =>
          c.symbol.toLowerCase().includes(customInput.toLowerCase()) ||
          c.label.toLowerCase().includes(customInput.toLowerCase())
      )
    : WORLD_CURRENCIES;

  const matched = WORLD_CURRENCIES.find((c) => c.symbol === value);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      {/* Trigger row: symbol badge + text input + toggle button */}
      <div 
        className={`flex h-9 w-full items-center rounded-lg border bg-background px-2.5 shadow-sm transition-all focus-within:ring-2 focus-within:ring-primary/20 ${
          open ? "border-primary ring-2 ring-primary/20" : "border-input hover:border-muted-foreground/30"
        }`}
      >
        {/* Symbol badge on left */}
        <span className="flex h-6 min-w-[26px] items-center justify-center rounded bg-primary/10 px-1.5 text-xs font-bold text-primary shrink-0 mr-2 select-none">
          {value || "$"}
        </span>

        {/* Input field */}
        <input
          ref={inputRef}
          type="text"
          value={open ? customInput : (matched ? matched.label : value)}
          placeholder={open ? "Search or type symbol..." : "Select currency"}
          onChange={handleCustomChange}
          onFocus={() => {
            setOpen(true);
            setCustomInput("");
          }}
          className="flex-1 min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground truncate"
          aria-label="Currency symbol"
        />

        {/* Toggle chevron */}
        <button
          type="button"
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              setOpen(true);
              setCustomInput("");
              inputRef.current?.focus();
            }
          }}
          className="ml-1 rounded p-1 text-muted-foreground hover:text-foreground transition-colors shrink-0"
          tabIndex={-1}
          aria-label="Toggle currency list"
        >
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {/* Dropdown Menu */}
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-full min-w-[260px] rounded-xl border border-border bg-popover p-1.5 shadow-xl animate-in fade-in-50 zoom-in-95">
          <div className="max-h-56 overflow-y-auto pr-1 space-y-0.5 custom-scrollbar">
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No matching currency found
              </div>
            )}
            {filtered.map((c, idx) => {
              const isSelected = value === c.symbol;
              return (
                <button
                  key={`${c.symbol}-${idx}`}
                  type="button"
                  onClick={() => handleSelect(c.symbol)}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
                    isSelected
                      ? "bg-primary/10 text-primary font-medium"
                      : "text-foreground hover:bg-muted/70"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 items-center justify-center rounded bg-muted/70 text-xs font-bold shrink-0 text-foreground">
                      {c.symbol}
                    </span>
                    <span className="text-xs truncate font-medium text-foreground/90">{c.label}</span>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Custom Input fallback option */}
          {customInput && !WORLD_CURRENCIES.some((c) => c.symbol === customInput) && (
            <div className="mt-1 border-t border-border/60 pt-1.5 px-1">
              <button
                type="button"
                onClick={() => handleSelect(customInput)}
                className="w-full flex items-center gap-2 text-xs font-medium text-primary hover:bg-primary/10 rounded-lg px-2 py-1.5 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Use &ldquo;{customInput}&rdquo; as currency symbol
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Budgets Panel ──────────────────────────────────────────────────────────
const BudgetsPanel = memo(function BudgetsPanel({
  income,
  setIncome,
  expense,
  setExpense,
  vat,
  setVat,
  currency,
  setCurrency,
}: any) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const monthlyBudgets = useBudget((s) => s.monthlyBudgets);
  const currencyState = useBudget((s) => s.currency);
  const now = new Date();
  const [ovMonth, setOvMonth] = useState(String(now.getMonth()));
  const [ovYear, setOvYear] = useState(String(now.getFullYear()));
  const [ovIncome, setOvIncome] = useState("");
  const [ovExpense, setOvExpense] = useState("");

  const overrideKey = `${ovYear}-${String(Number(ovMonth) + 1).padStart(2, "0")}`;

  // Sorted list of existing overrides
  const overrides = useMemo(() =>
    Object.entries(monthlyBudgets ?? {}).sort(([a], [b]) => b.localeCompare(a)),
    [monthlyBudgets]
  );

  // Year options: current ± 3 years
  const yearOptions = useMemo(() => {
    const yr = now.getFullYear();
    return Array.from({ length: 7 }, (_, i) => String(yr - 3 + i));
  }, []);

  const addOverride = () => {
    const inc = parseFloat(ovIncome);
    const exp = parseFloat(ovExpense);
    if (!inc && !exp) return;
    budgetActions.setMonthBudget(overrideKey, inc || 0, exp || 0);
    setOvIncome("");
    setOvExpense("");
  };

  function labelFor(key: string) {
    const [y, m] = key.split("-");
    const mIdx = Number(m) - 1;
    return `${getLocalizedMonth(mIdx, appLanguage, "long")} ${y}`;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* ── General ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("actions.general", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60">
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-t-2xl">
            <Label className="text-sm font-normal text-foreground shrink-0">{t("dialogs.currency", appLanguage)}</Label>
            <div className="w-[58%] max-w-[240px]">
              <CurrencyCombobox value={currency} onChange={setCurrency} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-b-2xl">
            <Label className="text-sm font-normal text-foreground shrink-0">{t("vat.vatRate", appLanguage)}</Label>
            <div className="relative w-[38%] max-w-[140px]">
              <Input
                type="number"
                inputMode="decimal"
                value={vat}
                onChange={(e) => setVat(e.target.value)}
                className="h-9 pr-7 text-right"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Default monthly budgets ── */}
      <section>
        <div className="flex items-center gap-1.5 px-1 pb-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("bills.monthlyBudget", appLanguage)}</p>
          <InfoHint text={t("bills.subtitle", appLanguage)} />
        </div>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Label className="text-sm font-normal text-foreground shrink-0">{t("transactions.income", appLanguage)}</Label>
            <Input type="number" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} className="h-9 w-[45%] max-w-[180px] text-right" />
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Label className="text-sm font-normal text-foreground shrink-0">{t("transactions.expense", appLanguage)}</Label>
            <Input type="number" inputMode="decimal" value={expense} onChange={(e) => setExpense(e.target.value)} className="h-9 w-[45%] max-w-[180px] text-right" />
          </div>
        </div>
      </section>

      {/* ── Per-month overrides ── */}
      <section>
        <div className="flex items-center gap-1.5 px-1 pb-2">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("filters.month", appLanguage)} Overrides</p>
          <InfoHint text={t("bills.subtitle", appLanguage)} />
        </div>

        <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
          <div className="grid grid-cols-2 gap-2 p-3 pb-0">
            <select
              value={ovMonth}
              onChange={(e) => setOvMonth(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={String(i)}>{getLocalizedMonth(i, appLanguage, "long")}</option>
              ))}
            </select>
            <select
              value={ovYear}
              onChange={(e) => setOvYear(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 p-3">
            <Input type="number" inputMode="decimal" className="h-9" placeholder={t("transactions.income", appLanguage)} value={ovIncome} onChange={(e) => setOvIncome(e.target.value)} />
            <Input type="number" inputMode="decimal" className="h-9" placeholder={t("transactions.expense", appLanguage)} value={ovExpense} onChange={(e) => setOvExpense(e.target.value)} />
          </div>
          <div className="px-3 pb-3">
            <Button onClick={addOverride} size="sm" className="w-full gap-1.5 rounded-lg" disabled={!ovIncome && !ovExpense}>
              <Plus className="h-4 w-4" />
              + {t("actions.apply", appLanguage)}: {labelFor(overrideKey)}
            </Button>
          </div>

          {overrides.length > 0 && (
            <div className="max-h-56 overflow-y-auto border-t border-border/60 divide-y divide-border/60">
              {overrides.map(([key, val]) => (
                <div key={key} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">{labelFor(key)}</div>
                    <div className="text-xs text-muted-foreground flex gap-3 mt-0.5">
                      <span className="text-success">↑ {formatMoney(val.income, currencyState)}</span>
                      <span className="text-destructive">↓ {formatMoney(val.expense, currencyState)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => budgetActions.deleteMonthBudget(key)}
                    className="shrink-0 rounded-full p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                    aria-label={`Remove override for ${labelFor(key)}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        {overrides.length === 0 && (
          <p className="px-1 pt-2 text-[11px] text-muted-foreground">{t("bills.noMatched", appLanguage)}</p>
        )}
      </section>
    </div>
  );
});

function SwipeableCategoryRow({
  c,
  editing,
  setEditing,
  editVal,
  setEditVal,
  handleSaveEdit,
  setDelTarget,
  swipedCategory,
  setSwipedCategory,
  enableSubcategories,
}: {
  c: string;
  editing: string | null;
  setEditing: (val: string | null) => void;
  editVal: string;
  setEditVal: (val: string) => void;
  handleSaveEdit: () => void;
  setDelTarget: (val: string) => void;
  swipedCategory: string | null;
  setSwipedCategory: (val: string | null) => void;
  enableSubcategories?: boolean;
}) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const subcategories = useBudget((s) => s.subcategories?.[c] || []);
  const [expanded, setExpanded] = useState(false);
  const [newSubcat, setNewSubcat] = useState("");
  const [translateX, setTranslateX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeDirectionRef = useRef<"horizontal" | "vertical" | null>(null);

  useEffect(() => {
    if (swipedCategory !== c && translateX !== 0) {
      setTranslateX(0);
    }
  }, [swipedCategory, c, translateX]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (editing === c) return;
    setSwipedCategory(c);
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    swipeDirectionRef.current = null;
    setIsSwiping(false);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (editing === c) return;
    if (!touchStartRef.current) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;

    if (!swipeDirectionRef.current) {
      if (Math.abs(deltaX) > 8 || Math.abs(deltaY) > 8) {
        swipeDirectionRef.current = Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical";
      }
    }

    if (swipeDirectionRef.current === "horizontal") {
      setIsSwiping(true);
      let initialOffset = 0;
      if (translateX < -30) initialOffset = -72;
      else if (translateX > 30) initialOffset = 72;

      const nextX = Math.min(80, Math.max(-80, initialOffset + deltaX));
      setTranslateX(nextX);
    }
  };

  const handleTouchEnd = () => {
    if (swipeDirectionRef.current === "horizontal") {
      if (translateX > 36) {
        // Swiped Right -> reveal Delete on left
        setTranslateX(72);
      } else if (translateX < -36) {
        // Swiped Left -> reveal Edit on right
        setTranslateX(-72);
      } else {
        setTranslateX(0);
      }
    }
    touchStartRef.current = null;
    swipeDirectionRef.current = null;
    setIsSwiping(false);
  };

  return (
    <div className="relative w-full rounded-xl border border-border/60 bg-card shrink-0 overflow-hidden">
      <div 
        className="relative w-full overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {/* ── Left Action Button: DELETE (Revealed on Swipe Right) ── */}
        <div 
          className="absolute left-0 top-0 bottom-0 flex items-center justify-start z-0"
          style={{ width: "72px" }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTranslateX(0);
              setDelTarget(c);
            }}
            className="h-full w-full bg-destructive text-destructive-foreground font-semibold text-xs flex items-center justify-center gap-1.5 active:opacity-90 transition-opacity cursor-pointer"
            aria-label="Delete Category"
          >
            <Trash2 className="h-4 w-4" />
            <span className="text-[11px] font-semibold">Delete</span>
          </button>
        </div>

        {/* ── Right Action Button: EDIT (Revealed on Swipe Left) ── */}
        <div 
          className="absolute right-0 top-0 bottom-0 flex items-center justify-end z-0"
          style={{ width: "72px" }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTranslateX(0);
              setEditing(c);
              setEditVal(c);
            }}
            className="h-full w-full bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-1.5 active:opacity-90 transition-opacity cursor-pointer"
            aria-label="Edit Category"
          >
            <Pencil className="h-4 w-4" />
            <span className="text-[11px] font-semibold">Edit</span>
          </button>
        </div>

        {/* ── Sliding Front Content ── */}
        <div 
          className="relative z-10 w-full flex items-center justify-between p-2.5 bg-card"
          style={{ 
            transform: `translateX(${translateX}px)`,
            transition: isSwiping ? "none" : "transform 200ms cubic-bezier(0.2, 0, 0, 1)" 
          }}
        >
          {editing === c ? (
            <div className="flex flex-1 items-center gap-2">
              <Input className="h-8 text-xs flex-1" value={editVal} onChange={(e) => setEditVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleSaveEdit(); }} autoFocus />
              <Button size="sm" className="h-8 px-3 text-xs" onClick={handleSaveEdit}>Save</Button>
              <Button size="sm" variant="ghost" className="h-8 px-3 text-xs" onClick={(e) => { e.stopPropagation(); setEditing(null); }}>Cancel</Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span 
                  className="text-xs font-semibold text-foreground truncate py-0.5"
                  style={{
                    transform: translateX < 0 ? `translateX(${Math.abs(translateX)}px)` : "none",
                    maxWidth: translateX < 0 ? `calc(100% - ${Math.abs(translateX) + 12}px)` : "calc(100% - 60px)",
                    transition: isSwiping ? "none" : "transform 200ms cubic-bezier(0.2, 0, 0, 1)"
                  }}
                >
                  {formatCategoryName(c, appLanguage)}
                </span>
                {enableSubcategories && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
                    title="Manage subcategories"
                  >
                    <span>{subcategories.length} sub</span>
                    <ChevronDown className={`h-2.5 w-2.5 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
                  </button>
                )}
              </div>
              {/* Desktop-only action buttons */}
              <div className="hidden md:flex items-center gap-1.5 relative z-30">
                <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-lg" onClick={(e) => { e.stopPropagation(); setEditing(c); setEditVal(c); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg" onClick={(e) => { e.stopPropagation(); setDelTarget(c); }}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {/* Mobile-only swipe hint */}
              <div 
                className="md:hidden text-[10px] text-muted-foreground flex items-center gap-1 mr-1 transition-opacity duration-200"
                style={{ opacity: Math.abs(translateX) > 10 ? 0 : 0.55 }}
              >
                <span className="tracking-tight text-[9px] font-medium">Del ⇄ Edit</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Expandable Subcategory Drawer ── */}
      {enableSubcategories && expanded && (
        <div className="border-t border-border/50 bg-muted/15 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5">
            <Input
              value={newSubcat}
              onChange={(e) => setNewSubcat(e.target.value)}
              placeholder={`Add subcategory for ${c}...`}
              className="h-7 text-xs flex-1 bg-background"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newSubcat.trim()) {
                  e.preventDefault();
                  budgetActions.addSubcategory(c, newSubcat.trim());
                  setNewSubcat("");
                }
              }}
            />
            <Button
              size="sm"
              className="h-7 px-2.5 text-xs rounded-lg shrink-0"
              onClick={() => {
                if (newSubcat.trim()) {
                  budgetActions.addSubcategory(c, newSubcat.trim());
                  setNewSubcat("");
                }
              }}
            >
              <Plus className="h-3 w-3 mr-0.5" /> Add
            </Button>
          </div>
          {subcategories.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {subcategories.map((sc) => (
                <span
                  key={sc}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-card text-foreground border border-border/60 shadow-xs"
                >
                  <span>{sc}</span>
                  <button
                    type="button"
                    onClick={() => budgetActions.removeSubcategory(c, sc)}
                    className="text-muted-foreground hover:text-destructive transition-colors ml-0.5 p-0.5 cursor-pointer"
                    aria-label={`Remove subcategory ${sc}`}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground italic px-0.5">No subcategories yet. Type above to add one.</p>
          )}
        </div>
      )}
    </div>
  );
}

const CategoryEditor = memo(function CategoryEditor() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const incomeCategories = useBudget((s) => s.incomeCategories);
  const expenseCategories = useBudget((s) => s.expenseCategories);
  const vatEnabledTypes = useBudget((s) => s.vatEnabledTypes);
  const transferCategories = useBudget((s) => s.transferCategories);
  const advanceCategories = useBudget((s) => s.advanceCategories);
  const reimbursementCategories = useBudget((s) => s.reimbursementCategories);
  const enableSubcategories = useBudget((s) => s.enableSubcategories);
  const enableSplitTransactions = useBudget((s) => s.enableSplitTransactions);

  const [selectedType, setSelectedType] = useState<TxType>("income");
  const [val, setVal] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [delTarget, setDelTarget] = useState<string | null>(null);
  const [swipedCategory, setSwipedCategory] = useState<string | null>(null);

  const categoryOptions: Array<{ value: TxType; label: string; description: string }> = [
    { value: "income", label: t("transactions.income", appLanguage), description: "Categories used for money you receive." },
    { value: "expense", label: t("transactions.expense", appLanguage), description: "Categories used for money you spend." },
    { value: "transfer", label: t("transactions.transfer", appLanguage), description: "Categories used when moving money between your own accounts." },
    { value: "advance", label: t("transactions.advance", appLanguage), description: "Categories used for money you lend or pay on behalf of someone else." },
    { value: "reimbursement", label: t("transactions.reimbursement", appLanguage), description: "Categories used when money is paid back to you." },
  ];

  const selectedMeta = categoryOptions.find((option) => option.value === selectedType) ?? categoryOptions[0];
  const rawList = selectedType === "income"
    ? incomeCategories
    : selectedType === "expense"
      ? expenseCategories
      : selectedType === "transfer"
        ? transferCategories
        : selectedType === "advance"
          ? advanceCategories
          : reimbursementCategories;

  const list = useMemo(
    () => [...rawList].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })),
    [rawList]
  );

  const handleAdd = () => {
    if (val.trim()) {
      budgetActions.addCategory(selectedType, val.trim());
      setVal("");
    }
  };

  const handleSaveEdit = () => {
    if (editing && editVal.trim() && editing !== editVal.trim()) {
      budgetActions.updateCategory(selectedType, editing, editVal.trim());
    }
    setEditing(null);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ── Category Group & VAT Settings ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.tabCategories", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.tabCategories", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">{t(`settings.${selectedType}CategoryDesc`, appLanguage)}</p>
              )}
            </div>
            <div className="w-[48%] max-w-[200px]">
              <Select value={selectedType} onValueChange={(value) => setSelectedType(value as TxType)}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Choose a category type" />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {(selectedType === "income" || selectedType === "expense") && (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="space-y-0.5 min-w-0 flex-1">
                <Label className="text-sm font-normal text-foreground">{t("vat.title", appLanguage)} ({selectedMeta.label})</Label>
                {!hideSettingsDescriptions && (
                  <p className="text-xs text-muted-foreground">{t("settings.vatToggleDesc", appLanguage)}</p>
                )}
              </div>
              <Switch
                checked={!!vatEnabledTypes?.[selectedType]}
                onCheckedChange={(v) => budgetActions.setTypeVat(selectedType, !!v)}
              />
            </div>
          )}
        </div>
      </section>

      {/* ── Phase 2 Opt-in Features (Subcategories & Split Transactions) ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Advanced Categorization & Phase 2</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">Enable Subcategories</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  Tag transactions with granular subcategories (e.g. Fuel or Parking under Transport).
                </p>
              )}
            </div>
            <Switch
              checked={enableSubcategories}
              onCheckedChange={(v) => budgetActions.setEnableSubcategories(!!v)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">Enable Split Transactions</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  Split a single expense or receipt across multiple categories and line items.
                </p>
              )}
            </div>
            <Switch
              checked={enableSplitTransactions}
              onCheckedChange={(v) => budgetActions.setEnableSplitTransactions(!!v)}
            />
          </div>
        </div>
      </section>

      {/* ── Category Items List ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{selectedMeta.label} ({list.length})</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3 overflow-hidden">
          <div className="flex gap-2">
            <Input
              value={val}
              onChange={(e) => setVal(e.target.value)}
              placeholder={`${t("actions.add", appLanguage)}...`}
              className="h-9 text-xs flex-1"
              onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
            />
            <Button onClick={handleAdd} size="sm" className="h-9 px-4 text-xs font-semibold rounded-lg">
              <Plus className="mr-1 h-4 w-4" /> {t("actions.add", appLanguage)}
            </Button>
          </div>
          <div className="flex flex-col gap-2 overflow-y-auto rounded-xl border border-border/60 p-3 max-h-[420px] min-h-[200px] content-start">
            {list.map((c) => (
              <SwipeableCategoryRow
                key={c}
                c={c}
                editing={editing}
                setEditing={setEditing}
                editVal={editVal}
                setEditVal={setEditVal}
                handleSaveEdit={handleSaveEdit}
                setDelTarget={setDelTarget}
                swipedCategory={swipedCategory}
                setSwipedCategory={setSwipedCategory}
                enableSubcategories={enableSubcategories}
              />
            ))}
            {list.length === 0 && <div className="text-center text-xs text-muted-foreground py-8">No categories added yet.</div>}
          </div>
        </div>
      </section>

      <AlertDialog open={!!delTarget} onOpenChange={(o) => !o && setDelTarget(null)}>
        <AlertDialogContent className="rounded-2xl p-6 bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-foreground">{t("dialogs.deleteTitle", appLanguage)}</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {t("dialogs.deleteCategoryDesc", appLanguage)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <AlertDialogCancel className="rounded-xl text-xs">{t("actions.cancel", appLanguage)}</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90 font-bold" onClick={() => {
              if (delTarget) budgetActions.removeCategory(selectedType, delTarget);
            }}>
              {t("actions.delete", appLanguage)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
});

const SourceEditor = memo(function SourceEditor() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const sources = useBudget((s) => s.sources);
  const list = sources || [];
  const [val, setVal] = useState("");
  
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [delTarget, setDelTarget] = useState<string | null>(null);

  const handleAdd = () => {
    if (val.trim()) { budgetActions.addSource(val.trim()); setVal(""); }
  };
  
  const handleSaveEdit = () => {
    if (editing && editVal.trim() && editing !== editVal.trim()) {
      budgetActions.updateSource(editing, editVal.trim());
    }
    setEditing(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.tabSources", appLanguage)} ({list.length})</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3 overflow-hidden">
          <div className="flex gap-2">
            <Input
              value={val}
              onChange={(e) => setVal(e.target.value)}
              placeholder="e.g. GTBank, Cash Wallet, Savings..."
              className="h-9 text-xs flex-1"
              onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
            />
            <Button onClick={handleAdd} size="sm" className="h-9 px-4 text-xs font-semibold rounded-lg">
              <Plus className="mr-1 h-4 w-4" /> {t("actions.add", appLanguage)}
            </Button>
          </div>
          <div className="flex flex-col gap-2 overflow-y-auto rounded-xl border border-border/60 p-3 max-h-[420px] min-h-[200px] content-start">
            {list.map((c) => (
              <div key={c} className="flex items-center justify-between rounded-lg border border-border/50 p-2.5 bg-muted/20 text-xs shrink-0">
                {editing === c ? (
                  <div className="flex flex-1 items-center gap-2">
                    <Input className="h-8 text-xs flex-1" value={editVal} onChange={(e) => setEditVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleSaveEdit(); }} autoFocus />
                    <Button size="sm" className="h-8 px-3 text-xs" onClick={handleSaveEdit}>{t("actions.save", appLanguage)}</Button>
                    <Button size="sm" variant="ghost" className="h-8 px-3 text-xs" onClick={() => setEditing(null)}>{t("actions.cancel", appLanguage)}</Button>
                  </div>
                ) : (
                  <>
                    <span className="text-sm font-medium text-foreground">{c}</span>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-lg" onClick={() => { setEditing(c); setEditVal(c); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg" onClick={() => setDelTarget(c)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ))}
            {list.length === 0 && <div className="text-center text-xs text-muted-foreground py-8">{t("settings.noSources", appLanguage)}</div>}
          </div>
        </div>
      </section>

      <AlertDialog open={!!delTarget} onOpenChange={(o) => !o && setDelTarget(null)}>
        <AlertDialogContent className="rounded-2xl p-6 bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-foreground">{t("dialogs.deleteSourceTitle", appLanguage, { name: delTarget || "" })}</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {t("dialogs.deleteSourceDesc", appLanguage)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <AlertDialogCancel className="rounded-xl text-xs">{t("actions.cancel", appLanguage)}</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90 font-bold" onClick={() => {
              if (delTarget) budgetActions.removeSource(delTarget);
            }}>
              {t("actions.delete", appLanguage)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
});



// ---------------------------------------------------------------------------
// AI Panel
// ---------------------------------------------------------------------------

const AiPanel = memo(function AiPanel() {
  const navigate = useNavigate();
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const aiKeys = useBudget((s) => s.aiKeys);
  const aiReceiptMode = useBudget((s) => s.aiReceiptMode);
  const aiStatementMode = useBudget((s) => s.aiStatementMode);
  const aiAssistantEnabled = useBudget((s) => s.aiAssistantEnabled);
  const aiWritePermissionEnabled = useBudget((s) => s.aiWritePermissionEnabled);
  const aiPredictiveEnabled = useBudget((s) => s.aiPredictiveEnabled);
  const aiVoicePreference = useBudget((s: any) => s.aiVoicePreference) || "sweet-female";
  const aiVoiceEngine = useBudget((s) => s.aiVoiceEngine ?? "cloud-ai");
  const aiCloudVoice = useBudget((s) => s.aiCloudVoice ?? "nova");
  const aiVoiceOutputEnabled = useBudget((s) => s.aiVoiceOutputEnabled);
  const keys = aiKeys || [];

  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [selectedModel, setSelectedModel] = useState("");
  const [systemVoices, setSystemVoices] = useState<UnifiedVoice[]>([]);
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  const fetchSystemVoices = useCallback(async () => {
    try {
      const list = await getUnifiedVoices();
      if (list.length > 0) {
        setSystemVoices(list);
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }, []);

  useEffect(() => {
    fetchSystemVoices();

    const handleVoicesChanged = () => {
      fetchSystemVoices();
    };

    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.addEventListener?.("voiceschanged", handleVoicesChanged);
      window.speechSynthesis.onvoiceschanged = handleVoicesChanged;
    }

    const interval = setInterval(() => {
      fetchSystemVoices();
    }, 300);

    const timeout = setTimeout(() => clearInterval(interval), 6000);

    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.removeEventListener?.("voiceschanged", handleVoicesChanged);
      }
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [fetchSystemVoices]);

  const isValidKey = newKey.trim().length > 10 || detectProvider(newKey) === "ollama";

  const handleAdd = () => {
    if (isValidKey) {
      if (editingId) {
        budgetActions.updateAiKey(editingId, {
          key: newKey.trim(),
          label: newLabel.trim() || detectProvider(newKey) + " Key",
          provider: detectProvider(newKey),
          selectedModel: selectedModel || undefined,
        });
        setEditingId(null);
      } else {
        budgetActions.addAiKey({
          id: generateUUID(),
          key: newKey.trim(),
          label: newLabel.trim() || detectProvider(newKey) + " Key",
          provider: detectProvider(newKey),
          isDefault: false,
          selectedModel: selectedModel || undefined,
        });
      }
      setNewKey("");
      setNewLabel("");
      setSelectedModel("");
      setAvailableModels([]);
      setTestResult(null);
    }
  };
  const handleEdit = (k: any) => {
    setEditingId(k.id);
    setNewKey(k.key);
    setNewLabel(k.label);
    const currentModel = k.selectedModel || "";
    setSelectedModel(isInvalidOrDecommissioned(currentModel) ? "" : currentModel);
    setTestResult(null);
    // Load models for the key being edited
    const prov = detectProvider(k.key);
    if (prov !== "unknown") {
      setLoadingModels(true);
      fetchAvailableModels(k.key, prov).then((models) => {
        setAvailableModels(models);
        if (models.length > 0 && (!currentModel || isInvalidOrDecommissioned(currentModel))) {
          setSelectedModel(models[0]);
        }
        setLoadingModels(false);
      });
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setNewKey("");
    setNewLabel("");
    setSelectedModel("");
    setAvailableModels([]);
    setTestResult(null);
  };

  const handleTest = async (keyToTest: string) => {
    setTesting(true);
    setTestResult(null);
    setAvailableModels([]);
    const prov = detectProvider(keyToTest);
    const result = await testApiKey(keyToTest, prov);
    setTestResult(result);
    setTesting(false);
    if (result.ok && prov !== "unknown") {
      setLoadingModels(true);
      fetchAvailableModels(keyToTest, prov).then((models) => {
        setAvailableModels(models);
        if (models.length > 0 && !selectedModel) {
          setSelectedModel(models[0]);
        }
        setLoadingModels(false);
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ── Tutorial Callout Banner ── */}
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs max-w-full overflow-hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-foreground truncate">{t("settings.aiTutorialBannerTitle", appLanguage)}</p>
            {!hideSettingsDescriptions && (
              <p className="text-[11px] text-muted-foreground leading-snug">{t("settings.aiTutorialBannerDesc", appLanguage)}</p>
            )}
          </div>
        </div>
        <Button
          size="sm"
          onClick={() => navigate({ to: "/ai-tutorial" })}
          className="text-xs font-bold shrink-0 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm w-full sm:w-auto"
        >
          <BookOpen className="h-3.5 w-3.5" /> {t("settings.readTutorial", appLanguage)}
        </Button>
      </div>

      {/* ── AI Assistant & Capabilities ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.aiFeaturesHeader", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("ai.predictiveTitle", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">{t("ai.predictiveDesc", appLanguage)}</p>
              )}
            </div>
            <Switch className="shrink-0" checked={aiPredictiveEnabled} onCheckedChange={(v) => budgetActions.setAiPredictiveEnabled(v)} />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("ai.conversationalTitle", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">{t("ai.conversationalDesc", appLanguage)}</p>
              )}
            </div>
            <Switch className="shrink-0" checked={aiAssistantEnabled} onCheckedChange={(v) => budgetActions.setAiAssistantEnabled(v)} />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-normal text-foreground">{t("ai.writePrivilegesTitle", appLanguage)}</Label>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${aiWritePermissionEnabled ? "bg-amber-500/10 text-amber-600 border-amber-500/30" : "bg-muted text-muted-foreground border-border"}`}>
                  {aiWritePermissionEnabled ? t("ai.writePrivilegesEnabled", appLanguage) : t("ai.writePrivilegesReadOnly", appLanguage)}
                </span>
              </div>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">{t("ai.writePrivilegesDesc", appLanguage)}</p>
              )}
            </div>
            <Switch className="shrink-0" checked={aiWritePermissionEnabled} onCheckedChange={(v) => budgetActions.setAiWritePermissionEnabled(v)} />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">AI Voice Spoken Responses</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">Automatically speak AI financial analysis and advice aloud.</p>
              )}
            </div>
            <Switch className="shrink-0" checked={aiVoiceOutputEnabled} onCheckedChange={(v) => budgetActions.setAiVoiceOutputEnabled(v)} />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-normal text-foreground">Voice Synthesis Engine</Label>
              </div>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  Choose between Studio-quality AI cloud speech or zero-cost native device voices.
                </p>
              )}
            </div>
            <div className="w-[48%] max-w-[200px]">
              <Select
                value={aiVoiceEngine || "cloud-ai"}
                onValueChange={(v: "cloud-ai" | "device") => {
                  budgetActions.setAiVoiceEngine(v);
                  toast.success(v === "cloud-ai" ? "Switched to Studio AI Voice (OpenAI HD)" : "Switched to Device Voice");
                }}
              >
                <SelectTrigger className="h-9 text-xs w-full">
                  <SelectValue placeholder="Select engine" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cloud-ai">🎙️ Studio AI (OpenAI HD)</SelectItem>
                  <SelectItem value="device">📱 Device Voice (Local)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-normal text-foreground">
                  {aiVoiceEngine === "cloud-ai" ? "AI Voice Persona" : "Device Voice Style"}
                </Label>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isTestingVoice}
                  className={`h-6 text-[10px] px-2 gap-1 shrink-0 transition-all ${
                    isTestingVoice
                      ? "bg-primary/20 text-primary border-primary/50 font-bold animate-pulse"
                      : ""
                  }`}
                  onClick={async () => {
                    setIsTestingVoice(true);
                    const hasOpenAiKey = !!keys.find((k) => k.provider === "openai")?.key;
                    if (aiVoiceEngine === "cloud-ai" && !hasOpenAiKey) {
                      toast.info("💡 To hear the real human ChatGPT voice, add an OpenAI API key (sk-...) above. Falling back to device voice.");
                    } else {
                      toast.success("Testing Voice Output...");
                    }
                    try {
                      if (aiVoiceEngine === "cloud-ai") {
                        const persona = CLOUD_VOICE_OPTIONS.find((v) => v.id === aiCloudVoice) || CLOUD_VOICE_OPTIONS[0];
                        await speakUnifiedText(persona.previewSample, undefined, { forceEngine: "cloud-ai" });
                      } else {
                        await speakUnifiedText("Hi! I am your Pacific Budget financial assistant voice.", aiVoicePreference, { forceEngine: "device" });
                      }
                    } catch {
                      /* ignore */
                    } finally {
                      setTimeout(() => setIsTestingVoice(false), 2500);
                    }
                  }}
                >
                  {isTestingVoice ? (
                    <>
                      <Volume2 className="h-3 w-3 text-primary animate-bounce" />
                      <span>{t("settings.speaking", appLanguage)}</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3" />
                      <span>{t("settings.testVoice", appLanguage)}</span>
                    </>
                  )}
                </Button>
              </div>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {aiVoiceEngine === "cloud-ai"
                    ? "Select an expressive human-like AI persona."
                    : t("settings.voiceStyleDesc", appLanguage)}
                </p>
              )}
            </div>
            <div className="w-[48%] max-w-[200px]">
              {aiVoiceEngine === "cloud-ai" ? (
                <Select
                  value={aiCloudVoice || "nova"}
                  onValueChange={(v: CloudAiVoice) => budgetActions.setAiCloudVoice(v)}
                >
                  <SelectTrigger className="h-9 text-xs w-full">
                    <SelectValue placeholder="Select persona" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLOUD_VOICE_OPTIONS.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        <div className="flex flex-col">
                          <span className="font-medium">{v.name}</span>
                          <span className="text-[10px] text-muted-foreground">{v.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Select
                  value={aiVoicePreference || "sweet-female"}
                  onValueChange={(v) => budgetActions.setAiVoicePreference(v)}
                  onOpenChange={(open) => {
                    if (open) {
                      fetchSystemVoices();
                      if (typeof window !== "undefined" && window.speechSynthesis) {
                        try {
                          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
                          window.speechSynthesis.getVoices();
                        } catch {
                          /* ignore */
                        }
                      }
                      let pollCount = 0;
                      const pollTimer = setInterval(async () => {
                        pollCount++;
                        const hasVoices = await fetchSystemVoices();
                        if (hasVoices || pollCount > 15) {
                          clearInterval(pollTimer);
                        }
                      }, 150);
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs w-full">
                    <SelectValue placeholder="Select voice" className="truncate" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto max-w-[calc(100vw-2.5rem)] sm:max-w-[420px]">
                    <SelectGroup>
                      <SelectLabel className="text-[10px] text-muted-foreground uppercase tracking-wider">Presets</SelectLabel>
                      <SelectItem value="sweet-female">Sweet Female (Jenny / Samantha)</SelectItem>
                      <SelectItem value="uk-female">UK Female (Sonia / Victoria)</SelectItem>
                      <SelectItem value="google-android">Google Android Female</SelectItem>
                      <SelectItem value="natural-male">Natural Male (Guy / Alex)</SelectItem>
                      <SelectItem value="system-default">System Default</SelectItem>
                    </SelectGroup>
                    {systemVoices.length > 0 && (
                      <>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel className="text-[10px] text-primary font-bold uppercase tracking-wider">
                            Installed Device Voices ({systemVoices.length})
                          </SelectLabel>
                          {systemVoices.map((v) => {
                            const val = v.id || v.name;
                            return (
                              <SelectItem key={val} value={val} className="max-w-full overflow-hidden">
                                <span className="truncate block max-w-[calc(100vw-5rem)] sm:max-w-[360px]" title={`${v.name} (${v.lang})`}>
                                  {v.name} ({v.lang})
                                </span>
                              </SelectItem>
                            );
                          })}
                        </SelectGroup>
                      </>
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── AI Parsing Modes ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.parsingHeader", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.receiptParsing", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">{t("settings.receiptParsingDesc", appLanguage)}</p>
              )}
            </div>
            <div className="w-[48%] max-w-[200px]">
              <Select value={aiReceiptMode} onValueChange={(value) => budgetActions.setAiReceiptMode(value as "off" | "local" | "hybrid" | "always")}>
                <SelectTrigger className="h-9 text-xs w-full">
                  <SelectValue placeholder="Choose mode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">{t("ai.modeOff", appLanguage)}</SelectItem>
                  <SelectItem value="local">{t("ai.modeLocal", appLanguage)}</SelectItem>
                  <SelectItem value="hybrid">{t("ai.modeHybrid", appLanguage)}</SelectItem>
                  <SelectItem value="always">{t("ai.modeAlways", appLanguage)}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </section>

      {/* ── Offline On-Device AI (Ollama & In-App WebGPU) ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Offline On-Device AI (100% Private)
        </p>
        <OfflineAiPanel />
      </section>

      {/* ── Optional Cloud AI Providers (API Keys) ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {editingId ? t("settings.editApiKeyHeader", appLanguage) : "Optional Cloud Provider (API Key)"}
        </p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4 overflow-hidden">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <Label className="text-xs mb-1.5 block font-medium">{t("settings.labelOptional", appLanguage)}</Label>
              <Input className="h-9 text-xs w-full" placeholder="e.g. Personal Grok" value={newLabel} onChange={e => setNewLabel(e.target.value)} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <Label className="text-xs mb-1.5 block font-medium">{t("settings.provider", appLanguage)}</Label>
              <div className="h-9 rounded-md border px-3 text-xs flex items-center bg-muted/40 text-muted-foreground">
                {newKey.trim() ? (
                 detectProvider(newKey) === "grok" ? "x.ai Grok" : 
                 detectProvider(newKey) === "groq" ? "Groq" : 
                 detectProvider(newKey) === "openai" ? "OpenAI" : 
                 detectProvider(newKey) === "anthropic" ? "Anthropic" : 
                 detectProvider(newKey) === "gemini" ? "Gemini" : "Unknown"
                ) : "Auto-detected"}
              </div>
            </div>
            <div className="col-span-2 relative">
              <Label className="text-xs mb-1.5 block font-medium">API Key</Label>
              <Input
                type={showKey ? "text" : "password"}
                value={newKey}
                onChange={(e) => { setNewKey(e.target.value); setTestResult(null); }}
                placeholder="xai-••••••••••••••••"
                className="pr-10 font-mono text-xs h-9 w-full"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-[27px] text-muted-foreground hover:text-foreground"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {testResult && (
            <div className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
              testResult.ok ? "border-success/40 bg-success/10 text-foreground" : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}>
              {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{testResult.ok ? "API key is valid and working!" : (testResult.error ?? "Key test failed.")}</span>
            </div>
          )}

          {(availableModels.length > 0 || loadingModels) && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Model</Label>
              {loadingModels ? (
                <div className="h-9 rounded-md border px-3 text-xs flex items-center gap-2 text-muted-foreground animate-pulse">
                  <Sparkles className="h-3.5 w-3.5" /> Loading available models…
                </div>
              ) : (
                <Select
                  value={selectedModel}
                  onValueChange={setSelectedModel}
                >
                  <SelectTrigger className="h-9 text-xs w-full">
                    <SelectValue placeholder="Choose a model" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto" position="popper" side="top" align="end">
                    {availableModels.map((m) => {
                      const badge = getModelBadge(m);
                      const displayName = getModelDisplayName(m);
                      return (
                        <SelectItem key={m} value={m} className="text-xs">
                          <div className="flex items-center justify-between w-full gap-2">
                            <span>
                              <span className="font-medium">{displayName}</span>{" "}
                              <span className="text-[10px] text-muted-foreground font-mono">({m})</span>
                            </span>
                            {badge && (
                              <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                                badge === "Recommended" ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" :
                                badge === "Fast" ? "bg-blue-500/20 text-blue-600 dark:text-blue-400" :
                                badge === "Smart" ? "bg-purple-500/20 text-purple-600 dark:text-purple-400" :
                                "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                              }`}>
                                {badge}
                              </span>
                            )}
                          </div>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              {!hideSettingsDescriptions && (
                <p className="text-[10px] text-muted-foreground">
                  This model will be used for all AI parsing with this key.
                </p>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            {editingId && (
              <Button variant="ghost" size="sm" onClick={cancelEdit} className="text-xs h-9">
                {t("actions.cancel", appLanguage)}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => handleTest(newKey.trim())} disabled={!isValidKey || testing} className="flex-1 text-xs h-9">
              {testing ? "Testing…" : t("settings.testKey", appLanguage)}
            </Button>
            <Button size="sm" onClick={handleAdd} disabled={!isValidKey} className="flex-1 text-xs h-9 font-semibold">
              {editingId ? t("actions.save", appLanguage) : t("settings.saveKey", appLanguage)}
            </Button>
          </div>
        </div>
      </section>

      {/* ── Saved Keys ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("settings.savedKeys", appLanguage)} ({keys.length})
        </p>
        <div className="space-y-2.5">
          {keys.map(k => (
            <div key={k.id} className={`flex flex-col gap-2 rounded-2xl border p-4 transition-all ${k.isDefault ? "border-primary/50 bg-primary/5 shadow-xs" : "border-border/70 bg-card"}`}>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold truncate text-foreground">{k.label}</span>
                  {k.isDefault && (
                    <Badge variant="secondary" className="text-[9px] h-4 py-0 px-1.5 flex gap-1 items-center bg-primary/20 text-primary hover:bg-primary/20 shrink-0 font-bold">
                      <Star className="h-2.5 w-2.5 fill-primary" /> Default
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!k.isDefault && (
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px] font-semibold" onClick={() => budgetActions.setDefaultAiKey(k.id)}>
                      {t("actions.apply", appLanguage)}
                    </Button>
                  )}
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg" onClick={() => handleEdit(k)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg" onClick={() => budgetActions.removeAiKey(k.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground min-w-0">
                <span className="font-mono bg-muted/60 px-2 py-0.5 rounded-md text-[10px] shrink-0 font-medium">
                  {k.key.substring(0, 8)}••••••••
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  {k.selectedModel && (
                    <span
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold truncate ${
                        isInvalidOrDecommissioned(k.selectedModel)
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : "bg-primary/10 text-primary"
                      }`}
                      title={
                        isInvalidOrDecommissioned(k.selectedModel)
                          ? `${k.selectedModel} (Decommissioned / Deprecated - Auto Falls Back)`
                          : k.selectedModel
                      }
                    >
                      <Sparkles className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">
                        {getModelDisplayName(k.selectedModel)}
                        {isInvalidOrDecommissioned(k.selectedModel) ? " (Legacy)" : ""}
                      </span>
                    </span>
                  )}
                  <span className="text-[10px] opacity-60 font-medium uppercase tracking-wider">{k.provider}</span>
                </div>
              </div>
            </div>
          ))}
          {keys.length === 0 && (
            <div className="text-center text-xs text-muted-foreground py-8 border rounded-2xl border-dashed border-border/70 bg-card/40">
              {t("settings.noAiKeys", appLanguage)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
});

// ---------------------------------------------------------------------------
// Reset Panel
// ---------------------------------------------------------------------------

const ResetPanel = memo(function ResetPanel({ onClose }: { onClose: () => void }) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const transactions = useBudget((s) => s.transactions);
  const [confirmOpen, setConfirmOpen] = useState(false);
  
  const workspaces = useWorkspaces((s) => s.workspaces);
  const activeId = useWorkspaces((s) => s.activeId);
  const activeWorkspace = workspaces.find((w) => w.id === activeId) || workspaces[0];

  const [allTx, setAllTx] = useState(false);
  const [incomeTx, setIncomeTx] = useState(false);
  const [expenseTx, setExpenseTx] = useState(false);
  const [vatTx, setVatTx] = useState(false);
  const [categories, setCategories] = useState(false);
  const [settings, setSettings] = useState(false);

  const nothingSelected = !allTx && !incomeTx && !expenseTx && !vatTx && !categories && !settings;

  const handleReset = () => {
    budgetActions.resetData({
      allTransactions: allTx,
      incomeTransactions: !allTx && incomeTx,
      expenseTransactions: !allTx && expenseTx,
      vatTransactions: !allTx && vatTx,
      categories,
      settings,
    });
    // Reset form
    setAllTx(false); setIncomeTx(false); setExpenseTx(false);
    setVatTx(false); setCategories(false); setSettings(false);
    setConfirmOpen(false);
    onClose();
  };

  const incomeCount = transactions.filter((t) => t.type === "income").length;
  const expenseCount = transactions.filter((t) => t.type === "expense").length;
  const vatCount = transactions.filter((t) => t.vat).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Danger notice */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-xs text-muted-foreground overflow-hidden">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <span className="leading-relaxed">{t("reset.alertText", appLanguage, { workspace: activeWorkspace?.name || "Pacific Budget" })}</span>
      </div>

      {/* Clear Transactions Section */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.tabReset", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <label className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <Checkbox
              id="reset-all-tx"
              checked={allTx}
              onCheckedChange={(c) => {
                const v = !!c;
                setAllTx(v);
                if (v) { setIncomeTx(false); setExpenseTx(false); setVatTx(false); }
              }}
              className="mt-0.5"
            />
            <div>
              <div className="text-sm font-medium text-foreground">{t("nav.transactions", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.deleteAllDesc", appLanguage, { count: transactions.length })}</div>
              )}
            </div>
          </label>

          <label className={`flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors ${allTx ? "opacity-40 pointer-events-none" : ""}`}>
            <Checkbox id="reset-income-tx" checked={incomeTx} disabled={allTx} onCheckedChange={(c) => setIncomeTx(!!c)} className="mt-0.5" />
            <div>
              <div className="text-sm font-medium text-foreground">{t("nav.income", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.deleteIncomeDesc", appLanguage, { count: incomeCount })}</div>
              )}
            </div>
          </label>

          <label className={`flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors ${allTx ? "opacity-40 pointer-events-none" : ""}`}>
            <Checkbox id="reset-expense-tx" checked={expenseTx} disabled={allTx} onCheckedChange={(c) => setExpenseTx(!!c)} className="mt-0.5" />
            <div>
              <div className="text-sm font-medium text-foreground">{t("nav.expenses", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.deleteExpenseDesc", appLanguage, { count: expenseCount })}</div>
              )}
            </div>
          </label>

          <label className={`flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors ${allTx ? "opacity-40 pointer-events-none" : ""}`}>
            <Checkbox id="reset-vat-tx" checked={vatTx} disabled={allTx} onCheckedChange={(c) => setVatTx(!!c)} className="mt-0.5" />
            <div>
              <div className="text-sm font-medium text-foreground">{t("nav.vat", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.deleteVatDesc", appLanguage, { count: vatCount })}</div>
              )}
            </div>
          </label>
        </div>
      </section>

      {/* Reset App Data Section */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.tabReset", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <label className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <Checkbox id="reset-categories" checked={categories} onCheckedChange={(c) => setCategories(!!c)} className="mt-0.5" />
            <div>
              <div className="text-sm font-medium text-foreground">{t("settings.tabCategories", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.restoreCategoriesDesc", appLanguage)}</div>
              )}
            </div>
          </label>

          <label className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <Checkbox id="reset-settings" checked={settings} onCheckedChange={(c) => setSettings(!!c)} className="mt-0.5" />
            <div>
              <div className="text-sm font-medium text-foreground">{t("settings.tabReset", appLanguage)}</div>
              {!hideSettingsDescriptions && (
                <div className="text-xs text-muted-foreground mt-0.5">{t("reset.restoreSettingsDesc", appLanguage)}</div>
              )}
            </div>
          </label>
        </div>
      </section>

      {/* Action button */}
      <Button
        variant="destructive"
        disabled={nothingSelected}
        onClick={() => setConfirmOpen(true)}
        className="w-full gap-2 font-bold h-10 rounded-xl"
      >
        <RotateCcw className="h-4 w-4" />
        {t("settings.tabReset", appLanguage)}
      </Button>

      {/* Confirmation dialog */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="rounded-2xl p-6 bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-foreground">{t("dialogs.deleteTitle", appLanguage)}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-xs text-muted-foreground leading-relaxed">
                The following data will be <strong>permanently deleted</strong> and cannot be recovered:
                <ul className="mt-2 space-y-1 text-xs list-disc pl-4">
                  {allTx && <li>All {transactions.length} transactions</li>}
                  {!allTx && incomeTx && <li>All income transactions ({incomeCount})</li>}
                  {!allTx && expenseTx && <li>All expense transactions ({expenseCount})</li>}
                  {!allTx && vatTx && <li>All VAT-flagged transactions ({vatCount})</li>}
                  {categories && <li>Categories (will be reset to defaults)</li>}
                  {settings && <li>App settings (will be reset to defaults)</li>}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <AlertDialogCancel className="rounded-xl text-xs">{t("actions.cancel", appLanguage)}</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90 font-bold"
              onClick={handleReset}
            >
              {t("settings.tabReset", appLanguage)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
});

// ---------------------------------------------------------------------------
// Language Panel
// ---------------------------------------------------------------------------

const LanguagePanel = memo(function LanguagePanel() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const selected = getLanguageOption(appLanguage);

  return (
    <div className="flex flex-col gap-6">
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.languageHeader", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4 overflow-hidden">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Globe className="h-4 w-4 text-primary" /> {t("settings.languageTitle", appLanguage)}
            </h3>
            {!hideSettingsDescriptions && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("settings.languageDesc", appLanguage)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {[SYSTEM_LANGUAGE_OPTION, ...SUPPORTED_LANGUAGES].map((lang) => {
              const isCurrent = appLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    if (appLanguage !== lang.code) {
                      budgetActions.setAppLanguage(lang.code);
                      toast.success(`Language set to ${lang.nativeName}`);
                    }
                  }}
                  className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isCurrent
                      ? "border-primary bg-primary/10 ring-1 ring-primary shadow-xs"
                      : "border-border/60 bg-muted/20 hover:bg-muted/50 hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl shrink-0">{lang.flag}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{lang.nativeName}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{lang.name}</p>
                    </div>
                  </div>
                  {isCurrent && <CheckCircle2 className="h-4 w-4 text-primary shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>

          {!hideSettingsDescriptions && (
            <div className="rounded-xl bg-primary/5 border border-primary/15 p-3.5 text-xs text-muted-foreground flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-foreground">{t("settings.activeConfig", appLanguage)}: {selected.flag} {selected.nativeName} ({selected.name})</span>
                <p className="text-[11px] mt-0.5 leading-relaxed">
                  {t("settings.activeDesc", appLanguage, { lang: selected.name })}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
});