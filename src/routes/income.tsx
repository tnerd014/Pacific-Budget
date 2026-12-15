import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { TrendingUp } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { FiltersBar, applyFilters, defaultFilters, getPreviousPeriodFilters, calculateTrend } from "@/components/budget/TransactionFilters";
import { formatMoney, useBudget, getVatDetails } from "@/lib/budget-store";
import { StatCard } from "@/components/budget/StatCard";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/income")({
  head: () => ({ meta: [{ title: "Income — Pacific Budget" }] }),
  component: IncomePage,
});

function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

function IncomePage() {
  const transactions = useBudget((s) => s.transactions);
  const vatRate = useBudget((s) => s.vatRate);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  
  const [filters, setFilters] = useState(defaultFilters());
  
  const incomeTxs = useMemo(() => {
    return transactions.filter((t) => t.type === "income");
  }, [transactions]);
  
  const { rows, total, avg } = useMemo(() => {
    const r = applyFilters(incomeTxs, filters);
    const t = r.reduce((a, x) => a + getVatDetails(x.amount, x.vat, vatRate).baseAmount, 0);
    const a = r.length > 0 ? t / r.length : 0;
    return { rows: r, total: t, avg: a };
  }, [incomeTxs, filters, vatRate]);

  const { prevRows, prevTotal, entriesTrend, revenueTrend } = useMemo(() => {
    const prevFilters = getPreviousPeriodFilters(filters);
    if (!prevFilters) return { prevRows: [], prevTotal: 0, entriesTrend: null, revenueTrend: null };
    
    const pr = applyFilters(incomeTxs, prevFilters);
    const pt = pr.reduce((a, x) => a + getVatDetails(x.amount, x.vat, vatRate).baseAmount, 0);
    
    const periodLabel = filters.month !== null ? "this month" : "this year";
    const et = calculateTrend(rows.length, pr.length, periodLabel);
    const st = calculateTrend(total, pt, periodLabel);
    
    return { prevRows: pr, prevTotal: pt, entriesTrend: et, revenueTrend: st };
  }, [incomeTxs, filters, vatRate, rows.length, total]);

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      {!hidePageHeadings && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("nav.income", appLanguage)}</h2>
            <p className="text-sm text-muted-foreground mt-1.5 font-medium">{t("income.subtitle", appLanguage)}</p>
          </div>
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="w-4 h-4" />
            <span className="text-xs font-semibold">{t("income.allMoneyIn", appLanguage)}</span>
          </div>
        </div>
      )}

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-3 gap-1.5 md:gap-4">
        <StatCard
          label={t("dashboard.totalEntries", appLanguage)}
          value={rows.length >= 1000 ? `${(rows.length / 1000).toFixed(1)}k` : String(rows.length)}
          fullValue={`${rows.length.toLocaleString()} entries`}
          trend={entriesTrend?.text}
          trendUp={entriesTrend?.isUp}
        />
        <StatCard
          label={t("dashboard.totalIncome", appLanguage)}
          value={fmt(total, currency)}
          fullValue={formatMoney(total, currency)}
          valueColor="text-emerald-600 dark:text-emerald-400"
          trend={revenueTrend?.text}
          trendUp={revenueTrend?.isUp}
          icon={<TrendingUp className="w-3.5 h-3.5 text-emerald-500" />}
        />
        <StatCard
          label={t("income.average", appLanguage)}
          value={fmt(avg, currency)}
          fullValue={formatMoney(avg, currency)}
          valueColor="text-emerald-600 dark:text-emerald-400"
        />
      </div>

      {/* ── Filters Bar ── */}
      <FiltersBar filters={filters} onChange={setFilters} type="income" />

      {/* ── Table ── */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <TransactionsTable rows={rows} emptyMessage={t("income.noIncome", appLanguage)} />
      </div>
    </div>
  );
}