import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { ArrowRightLeft } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { FiltersBar, applyFilters, defaultFilters } from "@/components/budget/TransactionFilters";
import { formatMoney, useBudget } from "@/lib/budget-store";
import { StatCard } from "@/components/budget/StatCard";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/transfers")({
  head: () => ({ meta: [{ title: "Transfers — Pacific Budget" }] }),
  component: TransfersPage,
});

function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

function TransfersPage() {
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  
  const [filters, setFilters] = useState(defaultFilters());
  
  const transferTxs = useMemo(() => {
    return transactions.filter((t) => t.type === "transfer");
  }, [transactions]);
  
  const { rows, totalVolume } = useMemo(() => {
    const r = applyFilters(transferTxs, filters);
    return { rows: r, totalVolume: r.reduce((a, t) => a + t.amount, 0) };
  }, [transferTxs, filters]);

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      {!hidePageHeadings && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("nav.transfers", appLanguage)}</h2>
            <p className="text-sm text-muted-foreground mt-1.5 font-medium">{t("transfers.subtitle", appLanguage)}</p>
          </div>
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <ArrowRightLeft className="w-4 h-4" />
            <span className="text-xs font-semibold">{t("transfers.internalMovement", appLanguage)}</span>
          </div>
        </div>
      )}

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-2 gap-1.5 md:gap-4">
        <StatCard
          label={t("transfers.totalVolume", appLanguage)}
          value={fmt(totalVolume, currency)}
          valueColor="text-blue-600"
        />
        <StatCard
          label={t("dashboard.totalEntries", appLanguage)}
          value={String(rows.length)}
          valueColor="text-foreground"
        />
      </div>

      {/* ── Filters Bar ── */}
      <FiltersBar filters={filters} onChange={setFilters} type="transfer" />

      {/* ── Table ── */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <TransactionsTable rows={rows} emptyMessage={t("transfers.noTransfers", appLanguage)} />
      </div>
    </div>
  );
}
