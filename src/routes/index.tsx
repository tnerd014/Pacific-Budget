import { createFileRoute } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useState, useRef, useCallback, useDeferredValue, lazy, Suspense, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Maximize2, Minimize2, HandCoins, TrendingDown, TrendingUp, AlertCircle, Flame, Sparkles, Compass, ChevronDown, ChevronUp, CalendarCheck2 } from "lucide-react";
import { generateAmbientFinancialRadar } from "@/lib/financial-radar";

const EBarChart = lazy(() => import("@/components/budget/echarts-charts").then((m) => ({ default: m.EBarChart })));
const EPieChart = lazy(() => import("@/components/budget/echarts-charts").then((m) => ({ default: m.EPieChart })));
const ELineChart = lazy(() => import("@/components/budget/echarts-charts").then((m) => ({ default: m.ELineChart })));

const CHART_FALLBACK = <div className="h-64 w-full rounded-xl bg-muted/25 animate-pulse" />;

// Singleton worker across Dashboard mounts — never killed & respawned on navigation!
let sharedDashboardWorker: Worker | null = null;
let lastSentTxRef: Transaction[] | null = null;
function getSharedDashboardWorker(): Worker {
  if (!sharedDashboardWorker) {
    sharedDashboardWorker = new DashboardWorker();
  }
  return sharedDashboardWorker;
}
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  budgetActions,
  formatMoney,
  getVatDetails,
  useBudget,
  type Transaction,
} from "@/lib/budget-store";
import { MONTHS } from "@/lib/budget-defaults";
import { t, getLocalizedMonth, translateCategory } from "@/lib/i18n";
import { formatDateForDisplay } from "@/lib/date-format";
import type { ComputeResult } from "@/lib/dashboard.worker";
import DashboardWorker from "@/lib/dashboard.worker?worker";
import { DashboardSkeleton } from "@/components/budget/SkeletonLoaders";
import { AutoFitText } from "@/components/budget/AutoFitText";

const TransactionDialog = lazy(() =>
  import("@/components/budget/TransactionDialog").then((m) => ({ default: m.TransactionDialog }))
);
const TransactionViewDialog = lazy(() =>
  import("@/components/budget/TransactionViewDialog").then((m) => ({ default: m.TransactionViewDialog }))
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pacific Budget — Income & Expense Tracker" },
      { name: "description", content: "Track income, expenses, VAT, and monthly budgets with a clean dashboard." },
      { property: "og:title", content: "Pacific Budget — Income & Expense Tracker" },
      { property: "og:description", content: "Track income, expenses, VAT, and monthly budgets with a clean dashboard." },
    ],
  }),
  component: Index,
});



const BREAKDOWN_COLORS = [
  "oklch(0.6 0.15 250)",
  "oklch(0.7 0.14 70)",
  "oklch(0.62 0.16 200)",
  "oklch(0.55 0.2 310)",
  "oklch(0.5 0.15 350)",
  "oklch(0.68 0.18 100)",
  "oklch(0.65 0.18 140)",
  "oklch(0.58 0.22 27)",
  "oklch(0.72 0.16 180)",
  "oklch(0.60 0.18 290)",
  "oklch(0.75 0.12 55)",
  "oklch(0.52 0.19 230)",
  "oklch(0.65 0.20 15)",
  "oklch(0.70 0.15 330)",
  "oklch(0.63 0.17 160)",
  "oklch(0.57 0.21 45)",
  "oklch(0.68 0.14 270)",
  "oklch(0.73 0.13 85)",
  "oklch(0.54 0.22 320)",
  "oklch(0.66 0.16 125)",
];

let cachedState = {
  month: new Date().getMonth(),
  year: new Date().getFullYear(),
  breakdownType: "expense" as "income" | "expense",
  cashflowView: "monthly" as "monthly" | "daily",
  advancesView: "filtered" as "filtered" | "all-time",
  source: null as string | null,
  result: null as ComputeResult | null,
};

function Index() {
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const monthlyIncomeBudget = useBudget((s) => s.monthlyIncomeBudget);
  const monthlyExpenseBudget = useBudget((s) => s.monthlyExpenseBudget);
  const monthlyBudgets = useBudget((s) => s.monthlyBudgets);
  const vatRate = useBudget((s) => s.vatRate);
  const plannedBills = useBudget((s) => s.plannedBills);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const dashboardFocusMode = useBudget((s) => s.dashboardFocusMode ?? false);
  const dashboardPinnedWidgets = useBudget(
    (s) => s.dashboardPinnedWidgets ?? ["cashfloat", "statCards", "topTransactions"]
  );
  const [showSecondaryAnalytics, setShowSecondaryAnalytics] = useState(false);
  const isWidgetVisible = useCallback(
    (id: string) => !dashboardFocusMode || showSecondaryAnalytics || dashboardPinnedWidgets.includes(id),
    [dashboardFocusMode, showSecondaryAnalytics, dashboardPinnedWidgets]
  );
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const now = useMemo(() => new Date(), []);
  const dateDisplayFormat = useBudget((s) => s.dateDisplayFormat || "dd/MM/yyyy");
  const [month, setMonth] = useState<number>(cachedState.month);
  const [year, setYear] = useState<number>(cachedState.year);
  const [breakdownType, setBreakdownType] = useState<"income" | "expense">(cachedState.breakdownType);
  const [cashflowView, setCashflowView] = useState<"monthly" | "daily">(cachedState.cashflowView);
  const [advancesView, setAdvancesView] = useState<"filtered" | "all-time">(cachedState.advancesView);
  const [source, setSource] = useState<string | null>(cachedState.source);
  const [topTxType, setTopTxType] = useState<"expense" | "income">("expense");
  const [selectedViewTx, setSelectedViewTx] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const topTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        if (topTxType === "expense") {
          if (t.type !== "expense" && t.type !== "advance") return false;
        } else {
          if (t.type !== "income" && t.type !== "reimbursement") return false;
        }
        if (source && t.source !== source) return false;
        if (year !== -1) {
          const txYear = new Date(t.date).getFullYear();
          if (txYear !== year) return false;
        }
        if (month !== -1) {
          const txMonth = new Date(t.date).getMonth();
          if (txMonth !== month) return false;
        }
        return true;
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [transactions, topTxType, source, year, month]);

  // Sync local view state to the global cache so it's preserved on remount
  useEffect(() => {
    cachedState.month = month;
    cachedState.year = year;
    cachedState.breakdownType = breakdownType;
    cachedState.cashflowView = cashflowView;
    cachedState.advancesView = advancesView;
    cachedState.source = source;
  }, [month, year, breakdownType, cashflowView, advancesView, source]);

  // Web Worker for off-main-thread chart aggregation.
  // The worker reference is stable for the lifetime of the component.
  const workerRef = useRef<Worker | null>(null);
  const [workerResult, setWorkerResult] = useState<ComputeResult | null>(cachedState.result);
  const [workerReady, setWorkerReady] = useState(cachedState.result !== null);

  // Attach to singleton worker (instant reuse, zero spin-up latency!)
  useEffect(() => {
    const worker = getSharedDashboardWorker();
    workerRef.current = worker;
    const onMessage = (e: MessageEvent<{ type: string; payload: ComputeResult }>) => {
      if (e.data.type === "RESULT") {
        cachedState.result = e.data.payload;
        setWorkerResult(e.data.payload);
        setWorkerReady(true);
      }
    };
    worker.addEventListener("message", onMessage);
    return () => worker.removeEventListener("message", onMessage);
  }, []);

  // Only structured-clone transactions to worker when the array reference actually changes!
  const postToWorker = useCallback(() => {
    const worker = workerRef.current || getSharedDashboardWorker();
    workerRef.current = worker;
    if (lastSentTxRef !== transactions) {
      lastSentTxRef = transactions;
      worker.postMessage({ type: "SET_TRANSACTIONS", payload: transactions });
    }
    worker.postMessage({
      type: "COMPUTE",
      payload: {
        year,
        month,
        incomeBudget: monthlyIncomeBudget,
        expenseBudget: monthlyExpenseBudget,
        monthlyBudgets,
        breakdownType,
        cashflowView,
        advancesView,
        source,
      },
    });
  }, [transactions, year, month, monthlyIncomeBudget, monthlyExpenseBudget, monthlyBudgets, breakdownType, cashflowView, advancesView, source]);

  // Zero delay on cold start (instant first paint!), tiny 35ms debounce on subsequent filter tweaks
  const hasPostedOnce = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!hasPostedOnce.current) {
      hasPostedOnce.current = true;
      postToWorker();
      return;
    }
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(postToWorker, 35);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [postToWorker]);

  const years = useMemo(() => {
    const set = new Set<number>([year !== -1 ? year : now.getFullYear(), now.getFullYear()]);
    transactions.forEach((t) => set.add(Number(t.date.slice(0, 4))));
    return [...set].sort((a, b) => b - a);
  }, [transactions, year, now]);

  const globalSources = useBudget((s) => s.sources);
  const sources = useMemo(() => {
    const txSources = transactions.map((t) => t.source).filter((src): src is string => !!src);
    return Array.from(new Set([...globalSources, ...txSources])).sort();
  }, [transactions, globalSources]);

  // useDeferredValue lets React render the page transition frame immediately,
  // then paint the heavy chart data in a lower-priority background render.
  // This is the key fix for the "lag on Home tap" — the nav button reacts
  // instantly and the charts populate a split-second later without freezing.
  const deferredResult = useDeferredValue(workerResult);

  // Destructure worker result with safe defaults so charts always have data
  // shapes to render (they just show zeros until the worker returns).
  const {
    monthIncome = 0,
    monthExpense = 0,
    yearIncome = 0,
    yearExpense = 0,
    totalAdvance = 0,
    totalReimbursement = 0,
    currentCashfloat = 0,
    chartData = [],
    dailyChartData = [],
    monthlyBudgetVariance = [],
    categoryBreakdown = [],
    incomeByCategoryData = [],
    expenseByCategoryData = [],
    advancesByCategory = [],
    reimbursementsByCategory = [],
    currentTotalAdvance = 0,
    currentTotalReimbursement = 0,
  } = deferredResult ?? {};

  const outstandingBalance = currentTotalAdvance - currentTotalReimbursement;

  const activeYmKey = useMemo(() => {
    if (month === -1) return null;
    const effYear = year === -1 ? now.getFullYear() : year;
    return `${effYear}-${String(month + 1).padStart(2, "0")}`;
  }, [year, month, now]);

  const activeMonthBudget = useMemo(() => {
    if (activeYmKey && monthlyBudgets[activeYmKey]) {
      return monthlyBudgets[activeYmKey];
    }
    return { income: monthlyIncomeBudget, expense: monthlyExpenseBudget };
  }, [activeYmKey, monthlyBudgets, monthlyIncomeBudget, monthlyExpenseBudget]);

  const incomeBudget = activeMonthBudget.income;
  const expenseBudget = activeMonthBudget.expense;

  const fmt = (v: number) => formatMoney(v, currency);

  const cashflowSeries = useMemo(
    () => [
      { key: "Income", name: t("transactions.income", appLanguage), color: "#10b981" },
      { key: "Expense", name: t("transactions.expense", appLanguage), color: "#f43f5e" },
    ],
    [appLanguage]
  );
  const incomeBudgetSeries = useMemo(
    () => [
      { key: "IncomeBudget", name: t("bills.monthlyBudget", appLanguage), color: "#3b82f6" },
      { key: "Income", name: t("bills.paid", appLanguage), color: "#10b981" },
    ],
    [appLanguage]
  );
  const expenseBudgetSeries = useMemo(
    () => [
      { key: "ExpenseBudget", name: t("bills.monthlyBudget", appLanguage), color: "#8b5cf6" },
      { key: "Expense", name: t("bills.paid", appLanguage), color: "#f43f5e" },
    ],
    [appLanguage]
  );
  const vatSeries = useMemo(
    () => [
      { key: "VatOwed", name: t("vat.vatOwed", appLanguage) || "VAT Owed", color: "#f59e0b" },
      { key: "VatPaid", name: t("vat.vatPaid", appLanguage) || "VAT Paid", color: "#10b981" },
    ],
    [appLanguage]
  );
  const incomeCatSeries = useMemo(
    () => [
      {
        key: "value",
        name: "Income",
        color: [
          "#10b981", "#06b6d4", "#3b82f6", "#14b8a6", "#84cc16",
          "#0284c7", "#22c55e", "#0d9488", "#16a34a", "#2563eb",
        ],
      },
    ],
    []
  );
  const expenseCatSeries = useMemo(
    () => [
      {
        key: "value",
        name: "Expenses",
        color: [
          "#f43f5e", "#f97316", "#f59e0b", "#ec4899", "#8b5cf6",
          "#a855f7", "#e11d48", "#ea580c", "#d97706", "#c026d3",
        ],
      },
    ],
    []
  );

  const localizedChartData = useMemo(() => {
    return chartData.map((row, idx) => ({
      ...row,
      month: getLocalizedMonth(idx, appLanguage, "short"),
    }));
  }, [chartData, appLanguage]);

  const localizedMonthlyBudgetVariance = useMemo(() => {
    return monthlyBudgetVariance.map((row, idx) => ({
      ...row,
      monthIndex: idx,
      month: getLocalizedMonth(idx, appLanguage, "long"),
      monthShort: getLocalizedMonth(idx, appLanguage, "short"),
    }));
  }, [monthlyBudgetVariance, appLanguage]);

  const { monthlyVatData, totalVatOwed, totalVatPaid, totalRemainingVat } = useMemo(() => {
    const targetYear = year === -1 ? now.getFullYear() : year;
    const targetYearStr = String(targetYear);

    // Pre-calculate month localized names once instead of per-transaction per-month
    const monthNames = MONTHS.map((mName, idx) => ({
      idx,
      full: getLocalizedMonth(idx, appLanguage, "long"),
      short: getLocalizedMonth(idx, appLanguage, "short"),
      fullLower: getLocalizedMonth(idx, appLanguage, "long").toLowerCase(),
      shortLower: getLocalizedMonth(idx, appLanguage, "short").toLowerCase(),
      engLower: mName.toLowerCase(),
      engShortLower: mName.toLowerCase().slice(0, 3),
    }));

    // Buckets for 12 months
    const buckets = Array.from({ length: 12 }, () => ({
      incomeVat: 0,
      expenseVat: 0,
      selfTaxVat: 0,
      vatPaid: 0,
    }));

    // Single-pass O(N) loop through transactions
    for (let i = 0; i < transactions.length; i++) {
      const t = transactions[i];
      if (source && t.source !== source) continue;
      if (!t.date || t.date.length < 7) continue;

      const txYear = t.date.slice(0, 4);
      if (txYear !== targetYearStr) continue;

      const txMonthIdx = Number(t.date.slice(5, 7)) - 1;
      if (txMonthIdx < 0 || txMonthIdx > 11) continue;

      // 1. VAT liability from transactions
      const d = getVatDetails(t.amount, t.vat, vatRate);
      if (d.hasVat) {
        if (t.type === "income") {
          buckets[txMonthIdx].incomeVat += d.vatAmount;
        } else if (t.type === "expense") {
          if (d.vatMode === "reverse") {
            buckets[txMonthIdx].selfTaxVat += d.vatAmount;
          } else {
            buckets[txMonthIdx].expenseVat += d.vatAmount;
          }
        }
      }

      // 2. VAT remittances paid
      if (t.type === "expense") {
        const n = (t.name || "").toLowerCase();
        const cat = (t.category || "").toLowerCase();
        const isVatPayment =
          n.includes("vat remittance") ||
          (cat === "taxes" && (n.includes("vat") || n.includes("tax"))) ||
          n.includes("vat payment") ||
          n.includes("vat settle") ||
          n.includes("paid vat") ||
          n.includes("vat paid");

        if (isVatPayment) {
          let matchedMonthIdx = -1;
          for (let m = 0; m < 12; m++) {
            const mn = monthNames[m];
            if (n.includes(mn.fullLower) || n.includes(mn.shortLower) || n.includes(mn.engLower) || n.includes(mn.engShortLower)) {
              matchedMonthIdx = m;
              break;
            }
          }

          if (matchedMonthIdx !== -1) {
            buckets[matchedMonthIdx].vatPaid += t.amount;
          } else {
            buckets[txMonthIdx].vatPaid += t.amount;
          }
        }
      }
    }

    let totOwed = 0;
    let totPaid = 0;

    const monthsData = buckets.map((b, idx) => {
      const net = (b.incomeVat + b.selfTaxVat) - b.expenseVat;
      const vatOwed = Math.max(0, Math.round(net * 100) / 100);
      const paid = Math.round(b.vatPaid * 100) / 100;
      totOwed += vatOwed;
      totPaid += paid;

      return {
        month: monthNames[idx].full,
        monthShort: monthNames[idx].short,
        VatOwed: vatOwed,
        VatPaid: paid,
      };
    });

    totOwed = Math.round(totOwed * 100) / 100;
    totPaid = Math.round(totPaid * 100) / 100;
    const remaining = Math.max(0, Math.round((totOwed - totPaid) * 100) / 100);

    return {
      monthlyVatData: monthsData,
      totalVatOwed: totOwed,
      totalVatPaid: totPaid,
      totalRemainingVat: remaining,
    };
  }, [transactions, year, now, source, vatRate, appLanguage]);

  const isDaily = cashflowView === "daily" && month !== -1;

  // Behavioral UX: "Safe to Spend Today" + Non-Punitive Weekly Check-in Rhythm
  const { safeToSpendToday, daysLeftInMonth, weeklyCheckInDays } = useMemo(() => {
    const today = new Date();
    const totalDays = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, totalDays - today.getDate() + 1);
    const remainingBudget = Math.max(0, expenseBudget - monthExpense);
    const safeDaily = expenseBudget > 0 ? remainingBudget / daysLeft : 0;

    // Distinct days with at least 1 logged transaction in the last 7 days
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(today.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    const activeDays = new Set<string>();
    for (const tx of transactions) {
      if (!tx.date) continue;
      const d = new Date(tx.date);
      if (d >= sevenDaysAgo && d <= today) {
        activeDays.add(tx.date.slice(0, 10));
      }
    }
    return {
      safeToSpendToday: safeDaily,
      daysLeftInMonth: daysLeft,
      weeklyCheckInDays: activeDays.size,
    };
  }, [expenseBudget, monthExpense, transactions]);

  const ambientRadarInsights = useMemo(
    () =>
      generateAmbientFinancialRadar(
        transactions,
        monthlyIncomeBudget,
        monthlyExpenseBudget,
        plannedBills,
        currency
      ).slice(0, 2),
    [transactions, monthlyIncomeBudget, monthlyExpenseBudget, plannedBills, currency]
  );

  // Show the exact-shape skeleton only on the very first load (cachedState.result was null).
  // On subsequent visits cachedState.result is already populated, so workerReady starts true
  // and we skip the skeleton entirely — preserving the instant navigation feel.
  if (!workerReady) {
    return <DashboardSkeleton />;
  }

  return (
    <div className={`pb-20 ${hidePageHeadings ? "space-y-2" : "space-y-4"}`}>
      {/* Header */}
      {!hidePageHeadings && (
        <div className="px-1 mb-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">{t("dashboard.title", appLanguage)}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("nav.dashboard", appLanguage)}</p>
        </div>
      )}

      {/* Cashfloat and Filters Row (Frozen / Sticky Header on scroll — solid bg for 60fps scroll) */}
      <div className="sticky top-0 z-20 bg-background pt-2 pb-3 -mt-4 md:-mt-2 -mx-4 px-4 sm:-mx-6 sm:px-6 md:-mx-10 md:px-10 border-b border-border/50 shadow-xs">
        <div className="flex flex-row gap-2 sm:gap-4 items-center max-w-7xl 2xl:max-w-[1440px] mx-auto">
          {/* Cashfloat Card */}
          <Card className="flex-1 p-3 sm:p-5 md:p-6 bg-gradient-to-br from-primary/15 via-card to-background border border-primary/20 text-foreground overflow-hidden relative shadow-sm select-none">
            <div className="absolute top-0 right-0 p-4 sm:p-8 opacity-10 text-primary pointer-events-none">
              <Maximize2 className="h-16 w-16 sm:h-24 sm:w-24" />
            </div>
            <div className="relative z-10 min-w-0">
              <p className="text-xs sm:text-sm text-muted-foreground font-medium">{t("dashboard.currentCashfloat", appLanguage)}</p>
              <AutoFitText
                as="h2"
                text={formatMoney(currentCashfloat, currency)}
                className="mt-1 font-bold tracking-tight text-foreground"
                maxFontSize={44}
                minFontSize={14}
              />
            </div>
          </Card>

          {/* Filters */}
          <div className={`flex flex-col gap-2 shrink-0 ${hidePageHeadings ? "justify-end" : ""}`}>
            <Select value={source || "all"} onValueChange={(v) => setSource(v === "all" ? null : v)}>
              <SelectTrigger className="w-full h-9 sm:h-12 md:h-14 rounded-lg sm:rounded-2xl bg-secondary/50 border-0 font-medium text-xs sm:text-base shadow-sm"><SelectValue placeholder={t("filters.allSources", appLanguage)} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filters.allSources", appLanguage)}</SelectItem>
                {sources.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex flex-row gap-2">
              <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
                <SelectTrigger className="w-[90px] sm:w-[130px] md:w-[150px] h-9 sm:h-12 md:h-14 rounded-lg sm:rounded-2xl bg-secondary/50 border-0 font-medium text-xs sm:text-base shadow-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="-1">{t("filters.allMonths", appLanguage)}</SelectItem>
                  {MONTHS.map((m, i) => <SelectItem key={m} value={String(i)}>{getLocalizedMonth(i, appLanguage)}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                <SelectTrigger className="w-[90px] sm:w-[100px] md:w-[120px] h-9 sm:h-12 md:h-14 rounded-lg sm:rounded-2xl bg-secondary/50 border-0 font-medium text-xs sm:text-base shadow-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="-1">{t("filters.allYears", appLanguage)}</SelectItem>
                  {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {/* Behavioral Habit Strip: Safe to Spend Today + Weekly Check-in + Ambient Radar */}
      <section className="grid gap-3 grid-cols-1 lg:grid-cols-3">
        <Card className="p-4 border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-background flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <Compass className="h-3.5 w-3.5 shrink-0" />
              <span>Safe to Spend Today</span>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground mt-0.5 truncate">
              {expenseBudget > 0 ? formatMoney(safeToSpendToday, currency) : "Set monthly budget"}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {expenseBudget > 0
                ? `${daysLeftInMonth} day${daysLeftInMonth === 1 ? "" : "s"} left this month`
                : "Add an expense budget in Settings to unlock daily pacing"}
            </p>
          </div>
          <div className="shrink-0 flex flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold border border-emerald-500/20">
              <CalendarCheck2 className="h-3 w-3" />
              {weeklyCheckInDays}/7 days
            </span>
            <span className="text-[10px] text-muted-foreground">Weekly rhythm</span>
          </div>
        </Card>

        {ambientRadarInsights.map((insight) => (
          <Card
            key={insight.id}
            className="p-3.5 border border-border/60 bg-card/80 flex items-start gap-2.5 min-w-0"
          >
            <span className="text-lg leading-none mt-0.5 shrink-0">{insight.icon}</span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate">{insight.title}</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5 line-clamp-2">
                {insight.message}
              </p>
            </div>
          </Card>
        ))}
      </section>

      {/* Stat cards */}
      {isWidgetVisible("statCards") && (
      <section className={`grid gap-3 w-full ${month === -1 ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4"}`}>
        {month !== -1 && (
          <>
            <StatCard label={`${getLocalizedMonth(month, appLanguage)} ${t("transactions.income", appLanguage)}`} value={monthIncome} budget={incomeBudget} tone="income" />
            <StatCard label={`${getLocalizedMonth(month, appLanguage)} ${t("transactions.expense", appLanguage)}`} value={monthExpense} budget={expenseBudget} tone="expense" />
          </>
        )}
        <StatCard label={`${year === -1 ? t("filters.allTime", appLanguage) : year} ${t("transactions.income", appLanguage)}`} value={yearIncome} budget={incomeBudget * 12} tone="income" />
        <StatCard label={`${year === -1 ? t("filters.allTime", appLanguage) : year} ${t("transactions.expense", appLanguage)}`} value={yearExpense} budget={expenseBudget * 12} tone="expense" />
      </section>
      )}

      {/* Top 5 Transactions Card (Option 1) */}
      {isWidgetVisible("topTransactions") && (
      <Card className="p-4 sm:p-5 border border-border/70 shadow-xs overflow-hidden">
        <div className="flex flex-row flex-nowrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
              topTxType === "expense" 
                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" 
                : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            }`}>
              {topTxType === "expense" ? <Flame className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-foreground truncate">
                {topTxType === "expense" 
                  ? (t("dashboard.topExpenses", appLanguage) || "Top 5 Expenses")
                  : (t("dashboard.topIncome", appLanguage) || "Top 5 Income")}
              </h3>
              <p className="text-[11px] text-muted-foreground truncate">
                {month === -1 ? t("filters.allMonths", appLanguage) : getLocalizedMonth(month, appLanguage)} {year === -1 ? t("filters.allYears", appLanguage) : year} {source ? `• ${source}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Expense / Income Toggle Switch */}
            <div className="flex rounded-lg bg-secondary/80 p-0.5 text-[11px] sm:text-xs font-semibold">
              <button
                type="button"
                onClick={() => setTopTxType("expense")}
                className={`flex items-center gap-1 px-2 py-1 sm:px-2.5 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                  topTxType === "expense"
                    ? "bg-card text-foreground font-bold shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <TrendingDown className="h-3 w-3 text-rose-500" />
                <span>{t("nav.expenses", appLanguage)}</span>
              </button>
              <button
                type="button"
                onClick={() => setTopTxType("income")}
                className={`flex items-center gap-1 px-2 py-1 sm:px-2.5 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                  topTxType === "income"
                    ? "bg-card text-foreground font-bold shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <TrendingUp className="h-3 w-3 text-emerald-500" />
                <span>{t("nav.income", appLanguage)}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Transactions List */}
        {topTransactions.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border/60">
            <p className="font-medium">
              {topTxType === "expense"
                ? "No expense transactions recorded for this period."
                : "No income transactions recorded for this period."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {topTransactions.map((tx, index) => {
              const maxAmount = topTransactions[0]?.amount || 1;
              const pctOfTop = Math.min(100, Math.round((tx.amount / maxAmount) * 100));
              return (
                <div
                  key={tx.id}
                  onClick={() => setSelectedViewTx(tx)}
                  className="group relative flex items-center justify-between gap-3 py-2.5 px-2 rounded-xl hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Rank Badge */}
                    <div className={`h-6 w-6 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      index === 0
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                        : index === 1
                        ? "bg-slate-500/20 text-slate-600 dark:text-slate-300 border border-slate-500/30"
                        : index === 2
                        ? "bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30"
                        : "bg-muted text-muted-foreground text-[10px]"
                    }`}>
                      {index + 1}
                    </div>

                    {/* Transaction Details */}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs sm:text-sm text-foreground truncate group-hover:text-primary transition-colors">
                          {tx.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{formatDateForDisplay(tx.date, dateDisplayFormat)}</span>
                        {tx.category && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded-md bg-muted/80 text-[10px] font-medium text-foreground/80 truncate max-w-[120px]">
                              {translateCategory(tx.category, appLanguage)}
                            </span>
                          </>
                        )}
                        {tx.source && (
                          <>
                            <span className="hidden sm:inline">•</span>
                            <span className="hidden sm:inline text-[10px] opacity-75">{tx.source}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Amount & Relative Indicator */}
                  <div className="flex flex-col items-end shrink-0 pl-2">
                    <span className={`text-xs sm:text-sm font-bold tracking-tight ${
                      topTxType === "expense" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                    }`}>
                      {topTxType === "expense" ? "-" : "+"}{formatMoney(tx.amount, currency)}
                    </span>
                    <div className="w-16 sm:w-20 bg-muted/60 h-1 rounded-full overflow-hidden mt-1">
                      <div
                        className={`h-full rounded-full ${
                          topTxType === "expense" ? "bg-rose-500/70" : "bg-emerald-500/70"
                        }`}
                        style={{ width: `${pctOfTop}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      )}

      {dashboardFocusMode && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setShowSecondaryAnalytics((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-border/70 bg-card hover:bg-muted/50 text-xs font-semibold text-muted-foreground hover:text-foreground transition-all cursor-pointer shadow-xs"
          >
            {showSecondaryAnalytics ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Hide extra analytics (Focus Mode)
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Show all analytics
              </>
            )}
          </button>
        </div>
      )}

      <Suspense fallback={CHART_FALLBACK}>
      {/* Cashflow bar */}
      {isWidgetVisible("cashflow") && (
      <ChartCard
        title={`${year === -1 ? t("filters.allTime", appLanguage) : year} ${t("dashboard.cashflow", appLanguage)}`}
        subtitle={isDaily ? `${t("filters.month", appLanguage)}: ${getLocalizedMonth(month, appLanguage)}` : t("dashboard.cashflow", appLanguage)}
        controls={
          month !== -1 && (
            <div className="flex rounded-md bg-secondary p-0.5 text-xs mr-2">
              {(["monthly", "daily"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setCashflowView(type)}
                  className={`rounded px-2.5 py-1 transition-all cursor-pointer capitalize ${cashflowView === type ? "bg-card text-foreground font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {type}
                </button>
              ))}
            </div>
          )
        }
      >
        <div className="echarts-chart-wrap h-64 sm:h-72 w-full min-w-0 overflow-hidden">
          <EBarChart
            data={isDaily ? dailyChartData : localizedChartData}
            xAxisKey={isDaily ? "day" : "month"}
            series={cashflowSeries}
            currency={currency}
          />
        </div>
      </ChartCard>
      )}

      {/* Income & Expense by category bars */}
      {isWidgetVisible("categoryBars") && (
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 w-full min-w-0">
        <ChartCard
          title={t("nav.income", appLanguage)}
          subtitle={`${month === -1 ? t("filters.allMonths", appLanguage) : getLocalizedMonth(month, appLanguage)} ${year === -1 ? t("filters.allYears", appLanguage) : year}`}
        >
          <div className="echarts-chart-wrap h-64 w-full min-w-0 overflow-hidden">
            <EBarChart data={incomeByCategoryData} xAxisKey="name" series={incomeCatSeries} currency={currency} />
          </div>
        </ChartCard>

        <ChartCard
          title={t("nav.expenses", appLanguage)}
          subtitle={`${month === -1 ? t("filters.allMonths", appLanguage) : getLocalizedMonth(month, appLanguage)} ${year === -1 ? t("filters.allYears", appLanguage) : year}`}
        >
          <div className="echarts-chart-wrap h-64 w-full min-w-0 overflow-hidden">
            <EBarChart data={expenseByCategoryData} xAxisKey="name" series={expenseCatSeries} currency={currency} />
          </div>
        </ChartCard>
      </div>
      )}

      {/* Category Pie */}
      {isWidgetVisible("categoryPie") && (
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">{t("dashboard.topCategories", appLanguage)}</h3>
            <p className="text-xs text-muted-foreground">{month === -1 ? t("filters.allMonths", appLanguage) : getLocalizedMonth(month, appLanguage)} {year === -1 ? t("filters.allYears", appLanguage) : year}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-md bg-secondary p-0.5 text-xs">
              {(["expense", "income"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setBreakdownType(type)}
                  className={`rounded px-2.5 py-1 transition-all cursor-pointer capitalize ${breakdownType === type ? "bg-card text-foreground font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {type === "expense" ? t("nav.expenses", appLanguage) : t("nav.income", appLanguage)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center">
            <p className="text-sm font-medium text-muted-foreground">{t("dashboard.noData", appLanguage)}</p>
            <p className="text-xs text-muted-foreground/60 mt-1">{t("dashboard.noDataSub", appLanguage)}</p>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-6 md:gap-12 items-center justify-center">
            <EPieChart data={categoryBreakdown} colors={BREAKDOWN_COLORS} currency={currency} />

            <div className="flex flex-col justify-center space-y-2.5 max-h-64 overflow-y-auto pr-2 w-full md:w-auto min-w-[250px] hide-scrollbar">
              {categoryBreakdown.map((item, index) => (
                <div key={item.name} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 truncate">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] }} />
                    <span className="font-medium text-foreground truncate">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-muted-foreground ml-4">
                    <span className="w-8 text-right">{item.pct}%</span>
                    <span className="text-foreground font-semibold w-20 text-right">{fmt(item.value)}</span>
                  </div>
                </div>
              ))}
              {categoryBreakdown.length > 6 && (
                <p className="text-[10px] text-muted-foreground/50 text-center pt-1 italic">Scroll to see all {categoryBreakdown.length} categories</p>
              )}
            </div>
          </div>
        )}
      </Card>
      )}

      {/* Income vs Budget & Expense vs Budget */}
      {isWidgetVisible("budgetVariance") && (
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 w-full min-w-0">
        <ChartCard
          title={t("dashboard.incomeVsBudget", appLanguage)}
          subtitle={String(year)}
        >
          <div className="echarts-chart-wrap h-64 w-full min-w-0 overflow-hidden">
            <EBarChart data={localizedMonthlyBudgetVariance} xAxisKey="monthShort" series={incomeBudgetSeries} currency={currency} />
          </div>
        </ChartCard>

        <ChartCard
          title={t("dashboard.expensesVsBudget", appLanguage)}
          subtitle={String(year)}
        >
          <div className="echarts-chart-wrap h-64 w-full min-w-0 overflow-hidden">
            <EBarChart data={localizedMonthlyBudgetVariance} xAxisKey="monthShort" series={expenseBudgetSeries} currency={currency} />
          </div>
        </ChartCard>
      </div>
      )}

      {/* Net cashflow line */}
      {isWidgetVisible("netCashflow") && (
      <ChartCard
        title={t("dashboard.netCashflowTrend", appLanguage)}
        subtitle={`${year === -1 ? now.getFullYear() : year} — ${t("dashboard.netCashflowSub", appLanguage)}`}
      >
        <div className="echarts-chart-wrap h-64 sm:h-72 w-full min-w-0 overflow-hidden">
          <ELineChart data={localizedMonthlyBudgetVariance} xAxisKey="monthShort" yAxisKey="NetCashflow" currency={currency} />
        </div>
      </ChartCard>
      )}

      {/* VAT Analysis (VAT Owed vs VAT Paid) — hidden for personal users with zero VAT unless pinned */}
      {isWidgetVisible("vatAnalysis") && (totalVatOwed > 0 || totalVatPaid > 0 || dashboardPinnedWidgets.includes("vatAnalysis")) && (
      <ChartCard
        title={t("vat.title", appLanguage) || "VAT Analysis"}
        subtitle={`${year === -1 ? now.getFullYear() : year} • ${(vatRate * 100).toFixed(1)}%`}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div
              className="rounded-lg border border-border/60 bg-muted/30 p-2 text-left min-w-0"
            >
              <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-tight truncate">
                {t("vat.vatOwed", appLanguage) || "VAT Owed"}
              </div>
              <AutoFitText text={fmt(totalVatOwed)} className="font-bold text-amber-600 dark:text-amber-400 mt-0.5" maxFontSize={16} minFontSize={10} />
            </div>
            <div
              className="rounded-lg border border-border/60 bg-muted/30 p-2 text-left min-w-0"
            >
              <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-tight truncate">
                {t("vat.vatPaid", appLanguage) || "VAT Paid"}
              </div>
              <AutoFitText text={fmt(totalVatPaid)} className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5" maxFontSize={16} minFontSize={10} />
            </div>
            <div
              className="rounded-lg border border-border/60 bg-muted/30 p-2 text-left min-w-0"
            >
              <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-tight truncate">
                {totalRemainingVat <= 0.01 && totalVatOwed > 0 ? "Status" : (t("vat.remainingDue", appLanguage) || "Remaining Due")}
              </div>
              <AutoFitText
                text={totalRemainingVat <= 0.01 ? (totalVatOwed > 0 ? "Fully Paid ✓" : "No Tax Due") : fmt(totalRemainingVat)}
                className={`font-bold mt-0.5 ${totalRemainingVat <= 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
                maxFontSize={16}
                minFontSize={10}
              />
            </div>
          </div>
          <div className="echarts-chart-wrap h-44 sm:h-56 w-full min-w-0 overflow-hidden">
            <EBarChart data={monthlyVatData} xAxisKey="monthShort" series={vatSeries} currency={currency} />
          </div>
        </div>
      </ChartCard>
      )}

      {/* Budget detail tables (combined with tabs) */}
      {isWidgetVisible("budgetTables") && (
      <Card className="p-4 sm:p-6">
        <Tabs defaultValue="income" className="w-full">
          <div className="flex flex-row items-center justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-foreground truncate">{t("dashboard.budgetVsActual", appLanguage)}</h3>
              <p className="text-sm text-muted-foreground truncate">{t("dashboard.detailedView", appLanguage, { year: String(year === -1 ? now.getFullYear() : year) })}</p>
            </div>
            <TabsList className="shrink-0">
              <TabsTrigger value="income">{t("transactions.income", appLanguage)}</TabsTrigger>
              <TabsTrigger value="expense">{t("transactions.expense", appLanguage)}</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="income" className="mt-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("filters.month", appLanguage)}</TableHead>
                  <TableHead className="text-right">{t("bills.monthlyBudget", appLanguage)}</TableHead>
                  <TableHead className="text-right">{t("bills.paid", appLanguage)}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {localizedMonthlyBudgetVariance.map((row) => (
                  <TableRow key={`inc-${row.monthIndex ?? row.month}`}>
                    <TableCell className="font-medium">{row.month}</TableCell>
                    <TableCell className="text-right">{fmt(row.IncomeBudget)}</TableCell>
                    <TableCell className="text-right">{fmt(row.Income)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabsContent>

          <TabsContent value="expense" className="mt-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("filters.month", appLanguage)}</TableHead>
                  <TableHead className="text-right">{t("bills.monthlyBudget", appLanguage)}</TableHead>
                  <TableHead className="text-right">{t("bills.paid", appLanguage)}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {localizedMonthlyBudgetVariance.map((row) => (
                  <TableRow key={`exp-${row.monthIndex ?? row.month}`}>
                    <TableCell className="font-medium">{row.month}</TableCell>
                    <TableCell className="text-right">{fmt(row.ExpenseBudget)}</TableCell>
                    <TableCell className="text-right">{fmt(row.Expense)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabsContent>
        </Tabs>
      </Card>
      )}

      {/* Advances vs Reimbursements Tracker */}
      {(totalAdvance > 0 || totalReimbursement > 0) && (
        <Card className="overflow-hidden mb-4">
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                  <HandCoins className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-foreground leading-tight sm:leading-normal">{t("advances.title", appLanguage)}</h3>
                  <p className="text-xs text-muted-foreground truncate">{t("advances.subtitle", appLanguage)}</p>
                </div>
              </div>
              
              <div className="flex shrink-0 rounded-md bg-secondary p-0.5 text-xs">
                {(["filtered", "all-time"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAdvancesView(type)}
                    className={`whitespace-nowrap rounded px-2.5 py-1 transition-all cursor-pointer capitalize ${advancesView === type ? "bg-card text-foreground font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {type === "filtered" ? t("filters.month", appLanguage) : t("filters.allTime", appLanguage)}
                  </button>
                ))}
              </div>
            </div>

            {/* Summary Row */}
            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="rounded-2xl bg-red-50 dark:bg-red-900/20 p-3 text-center min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-red-500 mb-1 truncate">{t("advances.totalAdvanced", appLanguage)}</p>
                <AutoFitText text={fmt(currentTotalAdvance)} align="center" className="font-bold text-red-600 dark:text-red-400" maxFontSize={18} minFontSize={10} />
              </div>
              <div className="rounded-2xl bg-green-50 dark:bg-green-900/20 p-3 text-center min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-green-600 mb-1 truncate">{t("advances.totalReimbursed", appLanguage)}</p>
                <AutoFitText text={fmt(currentTotalReimbursement)} align="center" className="font-bold text-green-600 dark:text-green-400" maxFontSize={18} minFontSize={10} />
              </div>
              <div className={`rounded-2xl p-3 text-center min-w-0 ${
                outstandingBalance > 0 ? "bg-amber-50 dark:bg-amber-900/20" : "bg-green-50 dark:bg-green-900/20"
              }`}>
                <p className={`text-[10px] font-bold uppercase tracking-wider mb-1 truncate ${
                  outstandingBalance > 0 ? "text-amber-600" : "text-green-600"
                }`}>{t("advances.outstandingBalance", appLanguage)}</p>
                <AutoFitText
                  text={fmt(Math.abs(outstandingBalance))}
                  align="center"
                  className={`font-bold ${
                    outstandingBalance > 0 ? "text-amber-600 dark:text-amber-400" : "text-green-600 dark:text-green-400"
                  }`}
                  maxFontSize={18}
                  minFontSize={10}
                />
              </div>
            </div>

            {/* Status Banner */}
            {outstandingBalance > 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 mb-4">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  You are owed <strong>{fmt(outstandingBalance)}</strong> that hasn't been paid back yet.
                </p>
              </div>
            ) : outstandingBalance < 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-3 mb-4">
                <TrendingUp className="h-4 w-4 text-green-600 shrink-0" />
                <p className="text-xs font-medium text-green-700 dark:text-green-400">
                  You've been fully reimbursed and received <strong>{fmt(Math.abs(outstandingBalance))}</strong> extra.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-secondary p-3 mb-4">
                <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
                <p className="text-xs font-medium text-muted-foreground">All advances have been fully reimbursed. You're even!</p>
              </div>
            )}

            {/* Breakdown by category */}
            {advancesByCategory.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("dashboard.breakdownByCategory", appLanguage)}
                </p>
                {advancesByCategory.map(({ name, amount }) => {
                  const reimbursed = reimbursementsByCategory.find(r => r.name.toLowerCase().includes(name.split(" - ")[1]?.toLowerCase() ?? ""))?.amount ?? 0;
                  const outstanding = amount - reimbursed;
                  const pct = amount > 0 ? Math.min(100, Math.round((reimbursed / amount) * 100)) : 0;
                  return (
                    <div key={name} className="rounded-xl bg-secondary/40 p-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <TrendingDown className="h-3.5 w-3.5 text-red-500 shrink-0" />
                          <span className="text-xs font-semibold text-foreground">{name}</span>
                        </div>
                        <span className="text-xs font-bold text-foreground">{fmt(amount)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex justify-between mt-1">
                        <span className="text-[10px] text-muted-foreground">{pct}% reimbursed</span>
                        {outstanding > 0 && <span className="text-[10px] font-semibold text-amber-600">Owed: {fmt(outstanding)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      )}

      </Suspense>



      {/* Transaction Details & Edit Modals */}
      <Suspense fallback={null}>
        {selectedViewTx && (
          <TransactionViewDialog
            open={!!selectedViewTx}
            onOpenChange={(open) => !open && setSelectedViewTx(null)}
            transaction={selectedViewTx}
            onEdit={(tx) => {
              setSelectedViewTx(null);
              setEditingTx(tx);
            }}
            onDelete={(tx) => {
              budgetActions.deleteTransaction(tx.id);
              setSelectedViewTx(null);
            }}
          />
        )}
        {editingTx && (
          <TransactionDialog
            open={!!editingTx}
            onOpenChange={(open) => !open && setEditingTx(null)}
            editing={editingTx}
          />
        )}
      </Suspense>
    </div>
  );
}

/** Shared card wrapper with built-in fullscreen/landscape support */
const ChartCard = memo(function ChartCard({
  title,
  subtitle,
  controls,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isFs, setIsFs] = useState(false);

  const openFullscreen = async () => {
    try {
      const el = cardRef.current;
      if (!el) return;
      await el.requestFullscreen?.();
      // Lock to landscape on Android / Chrome
      await (screen.orientation as any)?.lock?.("landscape-primary").catch(() => {});
      setIsFs(true);
    } catch {
      // fallback: just show a CSS overlay if fullscreen is blocked
      setIsFs(true);
    }
  };

  const closeFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      (screen.orientation as any)?.unlock?.();
    } catch {}
    setIsFs(false);
  };

  // Sync state when user presses the hardware back button / ESC
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsFs(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  return (
      <Card
        ref={cardRef}
        className={`${
          isFs
            ? "fixed inset-0 z-[9999] rounded-none bg-card border-0 flex flex-col p-3 sm:p-5 w-full h-[100dvh] max-h-[100dvh] max-w-[100dvw] overflow-hidden select-none"
            : "flex flex-col gap-4 p-4 sm:p-6 w-full min-w-0 overflow-hidden"
        }`}
      >
        <div className={isFs ? "flex flex-col gap-2 sm:gap-4 overflow-hidden bg-card w-full h-full min-w-0 flex-1" : "contents"}>
          <div className="flex items-start justify-between gap-2 w-full min-w-0 shrink-0">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-foreground">{title}</h3>
              {subtitle && <div className="text-xs sm:text-sm text-muted-foreground">{subtitle}</div>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {controls}
              {isFs ? (
                <button
                  onClick={closeFullscreen}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-md hover:bg-muted"
                  aria-label="Exit fullscreen"
                >
                  <Minimize2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Exit</span>
                </button>
              ) : (
                <button
                  onClick={openFullscreen}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-md hover:bg-muted"
                  aria-label="View fullscreen"
                >
                  <Maximize2 className="h-4 w-4" />
                  <span className="hidden sm:inline">View all</span>
                </button>
              )}
            </div>
          </div>
          <div className={isFs ? "flex-1 min-h-0 min-w-0 w-full flex flex-col [&>div]:flex-1 [&>div]:flex [&>div]:flex-col [&>div]:min-h-0 [&_.echarts-chart-wrap]:!flex-1 [&_.echarts-chart-wrap]:!h-full [&_.echarts-chart-wrap]:!min-h-0 [&_.echarts-chart-wrap]:!w-full [&_.echarts-for-react]:!h-full [&_.echarts-for-react]:!w-full" : "w-full min-w-0 overflow-hidden"}>
            {children}
          </div>
        </div>
      </Card>
  );
});



const StatCard = memo(function StatCard({
  label, value, budget, tone,
}: { label: string; value: number; budget: number; tone: "income" | "expense" }) {
  const currency = useBudget((s) => s.currency);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  const displayValue = formatMoney(value, currency);
  const pct = budget > 0 ? Math.min(100, Math.round((value / budget) * 100)) : 0;
  const isOverBudget = tone === "expense" && value > budget && budget > 0;
  const isNearBudget = tone === "expense" && !isOverBudget && pct >= 85 && budget > 0;
  const isTargetReached = tone === "income" && value >= budget && budget > 0;

  return (
    <Card className="p-3 sm:p-5 flex flex-col justify-between min-w-0 select-none">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1 mb-2 sm:mb-3">
          <p className="text-xs sm:text-sm text-muted-foreground capitalize font-medium truncate">{label}</p>
          <span className={`flex h-6 w-6 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full ${
            tone === "income"
              ? "bg-success/15 text-success"
              : isOverBudget
                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                : "bg-muted text-muted-foreground"
          }`}>
            {tone === "income" ? <ArrowDownRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </span>
        </div>
        <AutoFitText
          text={displayValue}
          className="font-bold tracking-tight text-foreground"
          maxFontSize={28}
          minFontSize={12}
        />
      </div>
      
      {budget > 0 && (
        <div className="mt-4 space-y-2">
          <Progress
            value={pct}
            className={`h-1.5 ${
              isOverBudget
                ? "[&>div]:bg-rose-500"
                : isNearBudget
                  ? "[&>div]:bg-amber-500"
                  : isTargetReached
                    ? "[&>div]:bg-emerald-500"
                    : ""
            }`}
          />
          <div className="flex justify-between text-[10px] sm:text-xs text-muted-foreground font-medium">
            <span className={
              isOverBudget
                ? "text-rose-600 dark:text-rose-400 font-semibold"
                : isNearBudget
                  ? "text-amber-600 dark:text-amber-400 font-semibold"
                  : isTargetReached
                    ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                    : ""
            }>
              {isOverBudget
                ? `${t("dashboard.over", appLanguage)} ${pct}%`
                : isTargetReached
                  ? `${pct}% ✓`
                  : `${pct}%`}
            </span>
            <span className="truncate ml-1">{t("dashboard.budget", appLanguage)} {currency}{Intl.NumberFormat(undefined, { notation: "compact" }).format(budget)}</span>
          </div>
        </div>
      )}
    </Card>
  );
});
