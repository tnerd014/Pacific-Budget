import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { TrendingDown } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { FiltersBar, applyFilters, defaultFilters, getPreviousPeriodFilters, calculateTrend } from "@/components/budget/TransactionFilters";
import { formatMoney, useBudget } from "@/lib/budget-store";
import { StatCard } from "@/components/budget/StatCard";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/expenses")({
  head: () => ({ meta: [{ title: "Expenses — Pacific Budget" }] }),
  component: ExpensesPage,
});

function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

function ExpensesPage() {
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  
  const [filters, setFilters] = useState(defaultFilters());
  
  const expenseTxs = useMemo(() => {
    return transactions.filter((t) => t.type === "expense");
  }, [transactions]);
  
  const { rows, total, avg } = useMemo(() => {
    const r = applyFilters(expenseTxs, filters);
    const t = r.reduce((a, x) => a + x.amount, 0);
    const a = r.length > 0 ? t / r.length : 0;
    return { rows: r, total: t, avg: a };
  }, [expenseTxs, filters]);

  const { prevRows, prevTotal, entriesTrend, spentTrend } = useMemo(() => {
    const prevFilters = getPreviousPeriodFilters(filters);
    if (!prevFilters) return { prevRows: [], prevTotal: 0, entriesTrend: null, spentTrend: null };
    
    const pr = applyFilters(expenseTxs, prevFilters);
    const pt = pr.reduce((a, x) => a + x.amount, 0);
    
    const periodLabel = filters.month !== null ? "this month" : "this year";
    const et = calculateTrend(rows.length, pr.length, periodLabel);
    const st = calculateTrend(total, pt, periodLabel);
    
    return { prevRows: pr, prevTotal: pt, entriesTrend: et, spentTrend: st };
  }, [expenseTxs, filters, rows.length, total]);

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      {!hidePageHeadings && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("nav.expenses", appLanguage)}</h2>
            <p className="text-sm text-muted-foreground mt-1.5 font-medium">{t("expenses.subtitle", appLanguage)}</p>
          </div>
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted text-muted-foreground border border-border/60">
            <TrendingDown className="w-4 h-4" />
            <span className="text-xs font-semibold">{t("expenses.allMoneyOut", appLanguage)}</span>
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
          label={t("dashboard.totalExpenses", appLanguage)}
          value={fmt(total, currency)}
          fullValue={formatMoney(total, currency)}
          valueColor="text-foreground"
          trend={spentTrend?.text}
          trendUp={spentTrend?.isUp}
          trendColor={spentTrend ? (spentTrend.isUp ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400") : undefined}
          icon={<TrendingDown className="w-3.5 h-3.5 text-muted-foreground" />}
        />
        <StatCard
          label={t("income.average", appLanguage)}
          value={fmt(avg, currency)}
          fullValue={formatMoney(avg, currency)}
          valueColor="text-foreground"
        />
      </div>

      {/* ── Filters Bar ── */}
      <FiltersBar filters={filters} onChange={setFilters} type="expense" />

      {/* ── Table ── */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <TransactionsTable rows={rows} emptyMessage={t("expenses.noExpenses", appLanguage)} />
      </div>
    </div>
  );
}