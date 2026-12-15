import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Scale, FileSpreadsheet, ArrowRight, CheckCircle2, Calendar } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { VatReconcileDialog } from "@/components/budget/VatReconcileDialog";
import { VatSettlementDialog } from "@/components/budget/VatSettlementDialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MONTHS } from "@/lib/budget-defaults";
import { formatMoney, useBudget, getVatDetails, type Transaction } from "@/lib/budget-store";
import { t, getLocalizedMonth } from "@/lib/i18n";

export const Route = createFileRoute("/vat")({
  head: () => ({ meta: [{ title: "VAT Report — Pacific Budget" }] }),
  component: VatPage,
});

function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}
import { StatCard } from "@/components/budget/StatCard";

function VatPage() {
  const transactions = useBudget((s) => s.transactions);
  const vatRate = useBudget((s) => s.vatRate);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const now = useMemo(() => new Date(), []);

  // Controls
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [month, setMonth] = useState<string>("all");
  const [year, setYear] = useState<string>(String(now.getFullYear()));
  const [reconcileTx, setReconcileTx] = useState<Transaction | null>(null);
  const [settlementOpen, setSettlementOpen] = useState(false);

  const years = useMemo(() => {
    const set = new Set<string>([String(now.getFullYear())]);
    transactions.forEach((t) => set.add(t.date.slice(0, 4)));
    return [...set].sort().reverse();
  }, [transactions, now]);

  // Compute overall VAT data for selected period
  const {
    allVatRows,
    incomeVat,
    expenseVat,
    selfTaxVat,
    netPayable,
    isCredit,
    taxableBase,
    grossTotal,
  } = useMemo(() => {
    let totIncome = 0;
    let totExpense = 0;
    let totSelfTax = 0;
    let totBase = 0;
    let totGross = 0;

    const rows = transactions.filter((t) => {
      const details = getVatDetails(t.amount, t.vat, vatRate);
      if (!details.hasVat) return false;
      if (year !== "all" && t.date.slice(0, 4) !== year) return false;
      if (month !== "all" && Number(t.date.slice(5, 7)) - 1 !== Number(month)) return false;

      if (t.type === "income") {
        totIncome += details.vatAmount;
      } else if (t.type === "expense") {
        if (details.vatMode === "reverse") {
          totSelfTax += details.vatAmount;
        } else {
          // both "add" (inclusive) and "yes" (exclusive) expenses are deductible input VAT
          totExpense += details.vatAmount;
        }
      }
      totBase += details.baseAmount;
      totGross += details.totalAmount;
      return true;
    });

    const net = totIncome + totSelfTax - totExpense;
    const isCredit = net < 0;

    return {
      allVatRows: rows,
      incomeVat: totIncome,
      expenseVat: totExpense,
      selfTaxVat: totSelfTax,
      netPayable: net,
      isCredit,
      taxableBase: totBase,
      grossTotal: totGross,
    };
  }, [transactions, vatRate, year, month]);

  // Monthly Concatenation / Summary for the active year (Single-pass O(N) aggregation)
  const monthlySummaries = useMemo(() => {
    const effectiveYear = year === "all" ? String(now.getFullYear()) : year;

    // Pre-calculate month localized names once
    const monthNames = Array.from({ length: 12 }, (_, i) => ({
      idx: i,
      short: getLocalizedMonth(i, appLanguage, "short"),
      full: getLocalizedMonth(i, appLanguage, "long"),
      fullLower: getLocalizedMonth(i, appLanguage, "long").toLowerCase(),
      shortLower: getLocalizedMonth(i, appLanguage, "short").toLowerCase(),
      engLower: MONTHS[i].toLowerCase(),
      engShortLower: MONTHS[i].toLowerCase().slice(0, 3),
    }));

    const buckets = Array.from({ length: 12 }, () => ({
      incVat: 0,
      expVat: 0,
      sTaxVat: 0,
      vatPaid: 0,
      count: 0,
      remittanceMentioned: false,
    }));

    for (let i = 0; i < transactions.length; i++) {
      const t = transactions[i];
      if (!t.date || t.date.length < 7) continue;

      const txYear = t.date.slice(0, 4);
      if (txYear !== effectiveYear) continue;

      const txMonthIdx = Number(t.date.slice(5, 7)) - 1;
      const validMonth = txMonthIdx >= 0 && txMonthIdx <= 11;

      // 1. VAT liability from transactions
      const details = getVatDetails(t.amount, t.vat, vatRate);
      if (details.hasVat && validMonth) {
        buckets[txMonthIdx].count++;
        if (t.type === "income") {
          buckets[txMonthIdx].incVat += details.vatAmount;
        } else if (t.type === "expense") {
          if (details.vatMode === "reverse") {
            buckets[txMonthIdx].sTaxVat += details.vatAmount;
          } else {
            buckets[txMonthIdx].expVat += details.vatAmount;
          }
        }
      }

      // 2. Remittance payments
      if (t.type === "expense") {
        const isExplicit = t.isVatRemittance === true;
        const n = (t.name || "").toLowerCase();
        const cat = (t.category || "").toLowerCase();
        const isVatPayment =
          isExplicit ||
          (t.isVatRemittance === undefined && (
            n.includes("vat remittance") ||
            (cat === "taxes" && (n.includes("vat") || n.includes("tax"))) ||
            n.includes("vat payment") ||
            n.includes("vat settle") ||
            n.includes("paid vat") ||
            n.includes("vat paid")
          ));

        if (isVatPayment) {
          const matchTarget = `${t.vatSettlementPeriod || ""} ${t.name || ""} ${t.notes || ""}`.toLowerCase();
          let matchedMonthIdx = -1;
          for (let m = 0; m < 12; m++) {
            const mn = monthNames[m];
            if (matchTarget.includes(mn.fullLower) || matchTarget.includes(mn.shortLower) || matchTarget.includes(mn.engLower) || matchTarget.includes(mn.engShortLower)) {
              matchedMonthIdx = m;
              break;
            }
          }

          if (matchedMonthIdx !== -1) {
            buckets[matchedMonthIdx].vatPaid += t.amount;
            buckets[matchedMonthIdx].remittanceMentioned = true;
          } else if (validMonth) {
            buckets[txMonthIdx].vatPaid += t.amount;
            buckets[txMonthIdx].remittanceMentioned = true;
          }
        }
      }
    }

    return buckets.map((b, i) => {
      const net = b.incVat + b.sTaxVat - b.expVat;
      const vatOwed = Math.max(0, Math.round(net * 100) / 100);
      const vatPaid = Math.round(b.vatPaid * 100) / 100;
      const isSettled = (vatPaid >= vatOwed && vatOwed > 0) || b.remittanceMentioned;

      return {
        monthIndex: i,
        monthName: monthNames[i].short,
        monthFull: monthNames[i].full,
        incomeVat: b.incVat,
        expenseVat: b.expVat,
        selfTaxVat: b.sTaxVat,
        netPayable: net,
        vatOwed,
        vatPaid,
        txCount: b.count,
        isSettled,
      };
    });
  }, [transactions, vatRate, year, now, appLanguage]);

  // Check if active single-month period is already settled
  const isCurrentPeriodSettled = useMemo(() => {
    if (month === "all") return false;
    const m = monthlySummaries[Number(month)];
    return m?.isSettled ?? false;
  }, [month, monthlySummaries]);

  // Group rows by month when viewing all months
  const groupedRowsByMonth = useMemo(() => {
    if (month !== "all") return null;

    const map = new Map<number, Transaction[]>();
    allVatRows.forEach((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return;
      const m = Number(t.date.slice(5, 7)) - 1;
      if (!map.has(m)) map.set(m, []);
      map.get(m)!.push(t);
    });

    // Sort months descending (e.g. Dec -> Jan)
    return Array.from(map.entries()).sort(([a], [b]) => b - a);
  }, [allVatRows, month, typeFilter]);

  // Filter rows for standard table display when single month is selected
  const tableRows = useMemo(() => {
    if (typeFilter === "all") return allVatRows;
    return allVatRows.filter((t) => t.type === typeFilter);
  }, [allVatRows, typeFilter]);

  const vatPct = (vatRate * 100).toFixed(1);

  // Period label for settlement dialog
  const periodLabel = useMemo(() => {
    const yr = year === "all" ? String(now.getFullYear()) : year;
    if (month === "all") return `Full Year ${yr}`;
    return `${getLocalizedMonth(Number(month), appLanguage, "long")} ${yr}`;
  }, [month, year, now, appLanguage]);


  return (
    <div className="space-y-4">
      {/* Top Banner */}
      {!hidePageHeadings && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 sm:p-5 rounded-2xl border border-border/80 shadow-sm">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {t("vat.title", appLanguage) || "Value Added Tax (VAT) Tracker"}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Income tax collected, deductible expense credits, and monthly settlement summaries.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="w-[125px] text-xs h-9 rounded-xl">
                <SelectValue placeholder={t("filters.month", appLanguage)} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filters.allMonths", appLanguage) || "All Months"}</SelectItem>
                {MONTHS.map((m, i) => (
                  <SelectItem key={m} value={String(i)}>
                    {getLocalizedMonth(i, appLanguage)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="w-[95px] text-xs h-9 rounded-xl">
                <SelectValue placeholder={t("filters.year", appLanguage)} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filters.allYears", appLanguage) || "All Years"}</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* 3/4 Stat cards grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* Income VAT */}
        <StatCard
          label={`Income VAT (${vatPct}%)`}
          value={fmt(incomeVat, currency)}
          fullValue={formatMoney(incomeVat, currency)}
          valueColor="#10b981"
          sub="Collected on sales (Liability)"
          icon={<TrendingDown className="w-4 h-4 text-emerald-500" />}
        />

        {/* Expense VAT */}
        <StatCard
          label={`Expense VAT (${vatPct}%)`}
          value={fmt(expenseVat, currency)}
          fullValue={formatMoney(expenseVat, currency)}
          valueColor="#3b82f6"
          sub="Deductible credits from bills"
          icon={<TrendingUp className="w-4 h-4 text-blue-500" />}
        />

        {/* Net Settlement Card */}
        <StatCard
          label={isCredit ? "VAT Credit / Refund" : "Net VAT to Pay"}
          value={formatMoney(Math.abs(netPayable), currency)}
          fullValue={formatMoney(Math.abs(netPayable), currency)}
          valueColor={isCredit ? "#10b981" : isCurrentPeriodSettled ? "#10b981" : "#f59e0b"}
          sub={
            isCredit
              ? "Credit balance (No tax owed)"
              : isCurrentPeriodSettled
              ? `Payment recorded for ${periodLabel}`
              : `Net due for ${periodLabel}`
          }
          icon={<Scale className={`w-4 h-4 ${isCredit || isCurrentPeriodSettled ? "text-emerald-500" : "text-amber-500"}`} />}
          action={
            isCurrentPeriodSettled ? (
              <div className="flex items-center justify-center gap-1 text-[10px] sm:text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 py-1 px-2 rounded-lg border border-emerald-500/20">
                <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Settled</span>
              </div>
            ) : netPayable > 0.01 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setSettlementOpen(true)}
                className="w-full h-7 sm:h-8 text-[10px] sm:text-[11px] font-bold rounded-lg sm:rounded-xl bg-amber-500 hover:bg-amber-600 text-white cursor-pointer flex items-center justify-center gap-1 shadow-xs"
              >
                <span>Record Payment</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            ) : isCredit ? (
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Credit</span>
              </div>
            ) : (
              <div className="text-[10px] text-muted-foreground">Balanced</div>
            )
          }
        />

        {/* Self-Tax or Tax Base */}
        {selfTaxVat > 0 ? (
          <StatCard
            label={`Self-Taxed (${vatPct}%)`}
            value={fmt(selfTaxVat, currency)}
            fullValue={formatMoney(selfTaxVat, currency)}
            valueColor="#f59e0b"
            sub="Reverse charge (Foreign/Untaxed)"
            icon={<Scale className="w-4 h-4 text-amber-500" />}
          />
        ) : (
          <StatCard
            label="Taxable Base"
            value={fmt(taxableBase, currency)}
            fullValue={formatMoney(taxableBase, currency)}
            sub={`Gross: ${fmt(grossTotal, currency)}`}
            icon={<FileSpreadsheet className="w-4 h-4 text-muted-foreground" />}
          />
        )}
      </div>

      {/* ── Monthly Filing Periods (Avoid Clutter & Enable 1-Click Filtering) ── */}
      <div className="bg-card p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-border/80 shadow-sm space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
            <span className="text-xs sm:text-sm font-bold text-foreground">
              Monthly Summary ({year === "all" ? now.getFullYear() : year})
            </span>
          </div>
          {month !== "all" && (
            <button
              type="button"
              onClick={() => setMonth("all")}
              className="text-[10px] sm:text-[11px] font-semibold text-primary hover:underline cursor-pointer"
            >
              All months
            </button>
          )}
        </div>

        {/* Month chips slider */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 scrollbar-none">
          <button
            type="button"
            onClick={() => setMonth("all")}
            className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold shrink-0 transition-all cursor-pointer border ${
              month === "all"
                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                : "bg-muted/40 text-muted-foreground hover:text-foreground border-border/60"
            }`}
          >
            All
          </button>
          {monthlySummaries.map((m) => {
            const isSelected = month === String(m.monthIndex);
            const hasData = m.txCount > 0;
            return (
              <button
                key={m.monthIndex}
                type="button"
                onClick={() => setMonth(String(m.monthIndex))}
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs shrink-0 transition-all cursor-pointer border flex items-center gap-1.5 ${
                  isSelected
                    ? "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                    : hasData
                    ? "bg-card text-foreground hover:bg-muted/50 border-border/80 font-medium"
                    : "bg-muted/20 text-muted-foreground/50 border-border/30 font-normal opacity-50"
                }`}
              >
                <span>{m.monthName}</span>
                {m.isSettled && (
                  <span
                    className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold"
                    title="VAT Remittance logged"
                  >
                    ✓
                  </span>
                )}
                {hasData && (
                  <span
                    className={`text-[9px] sm:text-[10px] font-mono px-1 py-0.2 rounded ${
                      isSelected
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : m.isSettled
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : m.netPayable > 0
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold"
                    }`}
                  >
                    {m.netPayable > 0 ? "+" : ""}
                    {formatMoney(m.netPayable, currency)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters Bar & Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
        {/* Table Type Filter Tabs */}
        <div className="flex rounded-lg bg-secondary p-1 text-xs shrink-0 self-start sm:self-auto">
          {[
            { id: "all", label: t("filters.allEntries", appLanguage) || "All Transactions" },
            { id: "income", label: t("transactions.income", appLanguage) || "Income Only" },
            { id: "expense", label: t("transactions.expense", appLanguage) || "Expenses Only" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id as any)}
              className={`rounded-md px-3 py-1.5 font-medium transition-all cursor-pointer whitespace-nowrap ${
                typeFilter === tab.id
                  ? "bg-card text-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-muted-foreground self-end sm:self-auto">
          {tableRows.length} {tableRows.length === 1 ? "transaction" : "transactions"} with VAT
        </div>
      </div>

      {/* Transactions Table: Grouped by Month if All Months selected to prevent clutter, otherwise single period */}
      {groupedRowsByMonth && month === "all" ? (
        <div className="space-y-6">
          {groupedRowsByMonth.map(([monthIdx, mRows]) => {
            const mSummary = monthlySummaries[monthIdx];
            return (
              <div key={monthIdx} className="space-y-2">
                <div className="flex items-center justify-between px-1 border-b border-border/60 pb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">
                      {getLocalizedMonth(monthIdx, appLanguage, "long")} {year === "all" ? now.getFullYear() : year}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({mRows.length} {mRows.length === 1 ? "entry" : "entries"})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Net VAT:</span>
                    <span
                      className={`text-xs font-mono font-bold ${
                        mSummary.netPayable > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {mSummary.netPayable > 0 ? "+" : ""}
                      {formatMoney(mSummary.netPayable, currency)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setMonth(String(monthIdx))}
                      className="h-6 text-[10px] px-2 rounded-md font-semibold text-primary"
                    >
                      Filter
                    </Button>
                  </div>
                </div>

                <TransactionsTable
                  rows={mRows}
                  emptyMessage="No VAT-flagged transactions in this month."
                  onRowClick={(t) => setReconcileTx(t)}
                  showVatAmount={true}
                  isVatMode={true}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <TransactionsTable
          rows={tableRows}
          emptyMessage="No VAT-flagged transactions in this period."
          onRowClick={(t) => setReconcileTx(t)}
          showVatAmount={true}
          isVatMode={true}
        />
      )}

      {/* Transaction Details Dialog */}
      <VatReconcileDialog
        open={!!reconcileTx}
        onOpenChange={(o) => !o && setReconcileTx(null)}
        transaction={reconcileTx}
      />

      {/* Monthly Settlement Dialog */}
      <VatSettlementDialog
        open={settlementOpen}
        onOpenChange={setSettlementOpen}
        periodLabel={periodLabel}
        incomeVat={incomeVat}
        expenseVat={expenseVat}
        selfTaxVat={selfTaxVat}
        netPayable={netPayable}
      />
    </div>
  );
}