import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState, useMemo, useEffect } from "react";
import { FileUp, Plus } from "lucide-react";
import { TransactionsTable } from "@/components/budget/TransactionsTable";
import { FiltersBar, applyFilters, defaultFilters, getPreviousPeriodFilters, calculateTrend } from "@/components/budget/TransactionFilters";
import { formatMoney, useBudget, budgetActions } from "@/lib/budget-store";
import { StatCard } from "@/components/budget/StatCard";
import { parseSharedTextToTransaction } from "@/lib/share-intent";
import { t } from "@/lib/i18n";

const BankImportDialog = lazy(() =>
  import("@/components/budget/ImportDialog").then((m) => ({ default: m.ImportDialog }))
);
const TransactionDialog = lazy(() =>
  import("@/components/budget/TransactionDialog").then((m) => ({ default: m.TransactionDialog }))
);

/** Abbreviated display: ₦12.5k / ₦1.2M */
function fmt(n: number, currency: string) {
  if (n >= 1_000_000_000) return `${currency}${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

export const Route = createFileRoute("/transactions")({
  head: () => ({ meta: [{ title: "Transactions — Pacific Budget" }] }),
  component: TransactionsPage,
});

interface SharedPayload {
  action?: string;
  type?: string;
  text?: string;
  files?: Array<{ name?: string; mimeType?: string; data?: string; uri?: string }>;
}

function TransactionsPage() {
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  
  const [filters, setFilters] = useState(defaultFilters());
  const [importOpen, setImportOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [initialSharedFile, setInitialSharedFile] = useState<File | null>(null);
  const [draftTransaction, setDraftTransaction] = useState<null | {
    type: "income" | "expense" | "transfer" | "advance" | "reimbursement";
    date: string;
    name: string;
    category: string;
    amount: number;
    notes?: string;
  }>(null);
  const [transactionDialogOpen, setTransactionDialogOpen] = useState(false);
  
  const rows = useMemo(() => applyFilters(transactions, filters), [transactions, filters]);
  const prevFilters = getPreviousPeriodFilters(filters);
  const prevRows = useMemo(() => prevFilters ? applyFilters(transactions, prevFilters) : [], [transactions, prevFilters]);

  const { totalIn, totalOut } = useMemo(() => ({
    totalIn: rows.filter((t) => t.type === "income").reduce((a, t) => a + t.amount, 0),
    totalOut: rows.filter((t) => t.type === "expense").reduce((a, t) => a + t.amount, 0),
  }), [rows]);

  const { prevTotalIn, prevTotalOut } = useMemo(() => ({
    prevTotalIn: prevFilters ? prevRows.filter((r) => r.type === "income").reduce((sum, r) => sum + r.amount, 0) : 0,
    prevTotalOut: prevFilters ? prevRows.filter((r) => r.type === "expense").reduce((sum, r) => sum + r.amount, 0) : 0,
  }), [prevRows, prevFilters]);

  const periodLabel = filters.month !== null ? "this month" : "this year";
  const entriesTrend = prevFilters ? calculateTrend(rows.length, prevRows.length, periodLabel) : null;
  const incomeTrend = prevFilters ? calculateTrend(totalIn, prevTotalIn, periodLabel) : null;
  const expensesTrend = prevFilters ? calculateTrend(totalOut, prevTotalOut, periodLabel) : null;


  // Process a pending share intent from sessionStorage.
  // Extracted so it can be called both on mount and when a new share arrives
  // while the page is already mounted (the android-share-intent-ready event).
  const processPendingShareIntent = () => {
    try {
      const raw = sessionStorage.getItem("pending-share-intent");
      if (!raw) return;

      const detail = JSON.parse(raw) as SharedPayload | undefined;
      sessionStorage.removeItem("pending-share-intent");
      if (!detail) return;

      // Reset any previously-open dialogs so the new share starts fresh
      setShareNotice(null);
      setInitialSharedFile(null);
      setDraftTransaction(null);
      setTransactionDialogOpen(false);
      setImportOpen(false);

      const firstFile = detail.files?.[0];
      if (detail.text?.trim()) {
        const parsed = parseSharedTextToTransaction(detail.text);
        if (parsed) {
          setDraftTransaction(parsed);
          setTransactionDialogOpen(true);
          setShareNotice("Shared text was turned into a draft transaction.");
        } else {
          setShareNotice("Shared text received. You can review or add it manually.");
        }
      } else if (firstFile?.data && firstFile.name && firstFile.mimeType) {
        try {
          const binary = atob(firstFile.data);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
          }
          const blob = new Blob([bytes], { type: firstFile.mimeType });
          const file = new File([blob], firstFile.name, { type: firstFile.mimeType });

          setInitialSharedFile(file);
          setTransactionDialogOpen(true);
        } catch {
          setShareNotice("Shared file received but could not be processed.");
        }
      } else {
        setShareNotice("Shared content received. The app is ready to help.");
        setImportOpen(true);
      }
    } catch (error) {
      console.error("Failed to process pending share intent", error);
      setShareNotice("The shared item was received, but the app could not process it yet.");
    }
  };

  // Run once on mount (handles the cold-start / first-navigation case).
  useEffect(() => {
    processPendingShareIntent();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-run whenever a new share arrives while the page is already open.
  // __root.tsx dispatches this event after writing to sessionStorage.
  useEffect(() => {
    const onReady = () => processPendingShareIntent();
    window.addEventListener("android-share-intent-ready", onReady);
    return () => window.removeEventListener("android-share-intent-ready", onReady);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleImportOpenChange = (next: boolean) => {
    setImportOpen(next);
    if (!next) {
      setShareNotice(null);
      setInitialSharedFile(null);
    }
  };

  const handleTransactionDialogOpenChange = (next: boolean) => {
    setTransactionDialogOpen(next);
    if (!next) {
      setDraftTransaction(null);
    }
  };

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      {!hidePageHeadings && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">{t("nav.transactions", appLanguage)}</h2>
            <p className="text-sm text-muted-foreground mt-1.5 font-medium">{t("transactions.title", appLanguage)}</p>
          </div>
        </div>
      )}

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-3 gap-1.5 md:gap-4">
        <StatCard
          label={t("nav.transactions", appLanguage)}
          value={rows.length >= 1000 ? `${(rows.length / 1000).toFixed(1)}k` : String(rows.length)}
          fullValue={`${rows.length.toLocaleString()} entries`}
          trend={entriesTrend?.text}
          trendUp={entriesTrend?.isUp}
        />
        <StatCard
          label={t("dashboard.totalIncome", appLanguage)}
          value={fmt(totalIn, currency)}
          fullValue={formatMoney(totalIn, currency)}
          valueColor="text-emerald-600 dark:text-emerald-400"
          trend={incomeTrend?.text}
          trendUp={incomeTrend?.isUp}
        />
        <StatCard
          label={t("dashboard.totalExpenses", appLanguage)}
          value={fmt(totalOut, currency)}
          fullValue={formatMoney(totalOut, currency)}
          valueColor="text-red-600 dark:text-red-400"
          trend={expensesTrend?.text}
          trendUp={expensesTrend?.isUp}
          trendColor={expensesTrend ? (expensesTrend.isUp ? "text-red-500" : "text-emerald-500") : undefined}
        />
      </div>

      {/* ── Filters Bar ── */}
      <FiltersBar filters={filters} onChange={setFilters} />

      {shareNotice && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">
          {shareNotice}
        </div>
      )}

      {/* ── Table ── */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <TransactionsTable rows={rows} emptyMessage="No transactions match these filters yet." />
      </div>

      <Suspense fallback={null}>
        {importOpen && <BankImportDialog open={importOpen} onOpenChange={handleImportOpenChange} initialFile={initialSharedFile} />}
        {transactionDialogOpen && (
          <TransactionDialog
            open={transactionDialogOpen}
            onOpenChange={handleTransactionDialogOpenChange}
            defaultType={draftTransaction?.type ?? "expense"}
            editing={null}
            initialReceiptFile={initialSharedFile}
            initialVoiceData={draftTransaction}
          />
        )}
      </Suspense>
    </div>
  );
}