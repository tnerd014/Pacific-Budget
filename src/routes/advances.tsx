import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { HandCoins } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { FiltersBar, applyFilters, defaultFilters } from "@/components/budget/TransactionFilters";
import { formatMoney, useBudget } from "@/lib/budget-store";
import { StatCard } from "@/components/budget/StatCard";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/advances")({
  head: () => ({ meta: [{ title: "Advances — Pacific Budget" }] }),
  component: AdvancesPage,
});

function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

function AdvancesPage() {
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  
  const [filters, setFilters] = useState(defaultFilters());
  
  const advanceTxs = useMemo(() => {
    return transactions.filter((t) => t.type === "advance" || t.type === "reimbursement");
  }, [transactions]);
  
  const { rows, totalAdvance, totalReimbursement, outstandingBalance } = useMemo(() => {
    const r = applyFilters(advanceTxs, filters);
    const ta = r.filter(t => t.type === "advance").reduce((a, t) => a + t.amount, 0);
    const tr = r.filter(t => t.type === "reimbursement").reduce((a, t) => a + t.amount, 0);
    return { 
      rows: r, 
      totalAdvance: ta, 
      totalReimbursement: tr, 
      outstandingBalance: ta - tr 
    };
  }, [advanceTxs, filters]);

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      {!hidePageHeadings && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("nav.advances", appLanguage)}</h2>
            <p className="text-sm text-muted-foreground mt-1.5 font-medium">{t("advances.subtitle", appLanguage)}</p>
          </div>
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400">
            <HandCoins className="w-4 h-4" />
            <span className="text-xs font-semibold">{t("advances.trackIous", appLanguage)}</span>
          </div>
        </div>
      )}

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-3 gap-1.5 md:gap-4">
        <StatCard
          label={t("advances.totalAdvanced", appLanguage)}
          value={fmt(totalAdvance, currency)}
          valueColor="text-red-600"
        />
        <StatCard
          label={t("advances.totalReimbursed", appLanguage)}
          value={fmt(totalReimbursement, currency)}
          valueColor="text-emerald-600"
        />
        <StatCard
          label={t("advances.outstandingBalance", appLanguage)}
          value={fmt(outstandingBalance, currency)}
          valueColor={outstandingBalance > 0 ? "text-amber-500" : "text-emerald-600"}
        />
      </div>

      {/* ── Filters Bar ── */}
      <FiltersBar filters={filters} onChange={setFilters} type={["advance", "reimbursement"]} />

      {/* ── Table ── */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <TransactionsTable rows={rows} emptyMessage={t("advances.noAdvances", appLanguage)} />
      </div>
    </div>
  );
}
