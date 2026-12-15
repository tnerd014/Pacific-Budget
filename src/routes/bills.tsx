import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect, memo } from "react";
import { ChevronLeft, ChevronRight, Plus, Wallet, Pencil, Trash2, Link2, Unlink, CheckCircle2, CircleDashed, MoreVertical, PlusCircle, Zap, ChevronsUpDown, Check, PauseCircle, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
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
import { StatCard } from "@/components/budget/StatCard";
import { budgetActions, useBudget, formatMoney, billIdForTx, type PlannedBill, type Transaction } from "@/lib/budget-store";
import { MONTHS } from "@/lib/budget-defaults";
import { t, getLocalizedMonth, translateCategory } from "@/lib/i18n";

const EMPTY_ARRAY: Transaction[] = [];

export const Route = createFileRoute("/bills")({
  head: () => ({ meta: [{ title: "Budgets — Pacific Budget" }] }),
  component: BillsPage,
});

function todayYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmt(n: number, currency: string) {
  if (n >= 1_000_000) return `${currency}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${currency}${(n / 1_000).toFixed(1)}k`;
  return formatMoney(n, currency);
}

function BillsPage() {
  const allBills = useBudget((s) => s.plannedBills);
  const assignments = useBudget((s) => s.billAssignments);
  const transactions = useBudget((s) => s.transactions);
  const currency = useBudget((s) => s.currency);
  const expenseCategories = useBudget((s) => s.expenseCategories);
  const sources = useBudget((s) => s.sources);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  const [month, setMonth] = useState(todayYm);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<PlannedBill | null>(null);

  // Filter bills for the active month (non-recurring bills appear ONLY in their created month)
  const bills = useMemo(() => {
    return allBills.filter((b) => {
      // Legacy items without month & recurring are treated as recurring across all months
      if (b.recurring === undefined && b.month === undefined) return true;
      const bMonth = b.month || b.createdAt.slice(0, 7);
      if (b.recurring) {
        return bMonth <= month;
      }
      return bMonth === month;
    });
  }, [allBills, month]);
  // Expenses in the selected month, indexed by bill id
  const { byBill, allMonthExpenses } = useMemo(() => {
    const monthTxs = transactions.filter(
      (t) => t.type === "expense" && t.date.slice(0, 7) === month,
    );
    const map = new Map<string, Transaction[]>();
    for (const t of monthTxs) {
      const bid = billIdForTx(t, bills, assignments);
      if (bid) {
        const arr = map.get(bid) ?? [];
        arr.push(t);
        map.set(bid, arr);
      }
    }
    return { byBill: map, allMonthExpenses: monthTxs };
  }, [transactions, bills, assignments, month]);

  const [kindFilter, setKindFilter] = useState<"all" | "bills" | "budgets">("all");
  const filteredBills = useMemo(() => {
    if (kindFilter === "all") return bills;
    if (kindFilter === "bills") return bills.filter((b) => b.kind === "bill" || (b.kind === undefined && b.recurring !== false));
    return bills.filter((b) => b.kind === "budget" || b.recurring === false);
  }, [bills, kindFilter]);

  const totals = useMemo(() => {
    const planned = bills
      .filter((b) => b.active && !(b.pausedUntil && month < b.pausedUntil))
      .reduce((a, b) => a + b.amount, 0);
    const paid = Array.from(byBill.values())
      .flat()
      .reduce((a, t) => a + t.amount, 0);
    return { planned, paid, remaining: planned - paid };
  }, [bills, byBill, month]);

  const [y, m] = month.split("-").map(Number);
  const monthLabel = appLanguage.startsWith("zh")
    ? `${y}年 ${getLocalizedMonth(m - 1, appLanguage, "long")}`
    : `${getLocalizedMonth(m - 1, appLanguage, "long")} ${y}`;
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === y && today.getMonth() + 1 === m;

  const openAdd = () => {
    setEditingBill(null);
    setDialogOpen(true);
  };
  const openEdit = (b: PlannedBill) => {
    setEditingBill(b);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6 pb-24">
      {!hidePageHeadings && (
        <div className="mb-2">
          <h2 className="text-2xl md:text-3xl font-extrabold text-foreground tracking-tight">
            {t("nav.bills", appLanguage)}
          </h2>
          <p className="text-sm text-muted-foreground mt-1.5 font-medium">
            {t("bills.title", appLanguage)}
          </p>
        </div>
      )}

      <div className="flex flex-row items-stretch justify-between gap-2 sm:gap-3">
        <Button onClick={openAdd} className="gap-1.5 sm:gap-2 shrink-0 rounded-xl sm:rounded-2xl h-[44px] sm:h-auto px-3 sm:px-4 text-xs sm:text-sm shadow-sm">
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>{t("bills.addBill", appLanguage)}</span>
        </Button>

        {/* Month selector */}
        <div className="flex-1 max-w-sm flex items-center justify-between gap-1 sm:gap-3 bg-card border border-border/60 rounded-xl sm:rounded-2xl px-1.5 sm:px-3 py-1 sm:py-2 shadow-sm h-[44px] sm:h-auto">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl shrink-0"
            onClick={() => setMonth((mm) => shiftMonth(mm, -1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 text-center flex flex-col justify-center leading-tight">
            <div className="text-xs sm:text-sm font-semibold whitespace-nowrap">{monthLabel}</div>
            {!isCurrentMonth && (
              <button
                type="button"
                onClick={() => setMonth(todayYm())}
                className="text-[10px] text-primary hover:underline font-bold transition-all -mt-0.5 tracking-tight inline-block"
              >
                {t("bills.jumpToThisMonth", appLanguage)}
              </button>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl shrink-0"
            onClick={() => setMonth((mm) => shiftMonth(mm, 1))}
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Summary card */}
      <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border border-border/60 shadow-sm bg-gradient-to-br from-card to-muted/20">
        <div className="grid grid-cols-3 gap-2 sm:gap-4 text-center divide-x divide-border/60">
          <div>
            <div className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("bills.totalPlanned", appLanguage) || t("bills.totalBills", appLanguage) || "Total Planned"}
            </div>
            <div className="text-sm sm:text-xl font-black text-foreground mt-0.5 sm:mt-1">{fmt(totals.planned, currency)}</div>
          </div>
          <div className="pl-2 sm:pl-4">
            <div className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("bills.paidPlanned", appLanguage) || "Paid / Planned"}
            </div>
            <div className="text-sm sm:text-xl font-black text-emerald-500 mt-0.5 sm:mt-1">{fmt(totals.paid, currency)}</div>
          </div>
          <div className="pl-2 sm:pl-4">
            <div className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {totals.remaining < 0 ? (t("bills.overpaidBy", appLanguage) || "Overpaid by") : (t("bills.remaining", appLanguage) || "Remaining")}
            </div>
            <div className={`text-sm sm:text-xl font-black mt-0.5 sm:mt-1 ${totals.remaining < 0 ? "text-destructive" : "text-foreground"}`}>
              {fmt(Math.abs(totals.remaining), currency)}
            </div>
          </div>
        </div>
      </Card>

      {/* Kind Filter Tabs: Separate Recurring Bills vs Category Budgets */}
      <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-xl w-fit">
        {(
          [
            { id: "all", label: `All (${bills.length})` },
            { id: "bills", label: "Recurring Bills" },
            { id: "budgets", label: "Category Budgets" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setKindFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              kindFilter === tab.id
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Bills list */}
      {filteredBills.length === 0 ? (
        <Card className="p-8 text-center space-y-3 rounded-2xl border-dashed border-2">
          <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-foreground">
              {t("bills.noBills", appLanguage) !== "bills.noBills" ? t("bills.noBills", appLanguage) : "No Planned Budget"}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
              {t("bills.noBillsDesc", appLanguage) !== "bills.noBillsDesc"
                ? t("bills.noBillsDesc", appLanguage)
                : "Set a monthly budget for each category and watch your expenses settle against it."}
            </p>
          </div>

          <Button onClick={openAdd} className="gap-2">
            <Plus className="w-4 h-4" /> {t("bills.addBill", appLanguage) !== "bills.addBill" ? t("bills.addBill", appLanguage) : "Add Budget"}
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredBills.map((b) => (
            <BillCard
              key={b.id}
              bill={b}
              currentMonth={month}
              linked={byBill.get(b.id) ?? EMPTY_ARRAY}
              candidateTxs={allMonthExpenses}
              assignments={assignments}
              onEdit={() => openEdit(b)}
            />
          ))}
        </div>
      )}

      <BillDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        bill={editingBill}
        currentMonth={month}
        categories={expenseCategories}
        sources={sources}
      />
    </div>
  );
}

// ── Bill card ─────────────────────────────────────────────────────────────
const BillCard = memo(function BillCard({
  bill,
  currentMonth,
  linked,
  candidateTxs,
  assignments,
  onEdit,
}: {
  bill: PlannedBill;
  currentMonth: string;
  linked: Transaction[];
  candidateTxs: Transaction[];
  assignments: Record<string, string>;
  onEdit: () => void;
}) {
  const currency = useBudget((s) => s.currency);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  const [open, setOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState("Paused");
  const [resumeMonth, setResumeMonth] = useState(() => shiftMonth(currentMonth, 1));

  const isPausedThisMonth = Boolean(bill.pausedUntil && currentMonth < bill.pausedUntil);
  const isBudgetCap = bill.kind === "budget" || !bill.recurring;
  const paid = linked.reduce((a, t) => a + t.amount, 0);
  const pct = bill.amount > 0 ? Math.min(100, (paid / bill.amount) * 100) : 0;
  const remaining = Math.max(0, bill.amount - paid);
  const settled = paid >= bill.amount && bill.amount > 0;
  const partial = paid > 0 && !settled;
  const over = paid > bill.amount && bill.amount > 0;

  const status = !bill.active || isPausedThisMonth
    ? {
        label: isPausedThisMonth ? `Paused until ${bill.pausedUntil}` : "Paused",
        cls: "bg-muted text-muted-foreground",
        Icon: PauseCircle,
      }
    : isBudgetCap && over
      ? { label: "Over Cap", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-400", Icon: CircleDashed }
      : isBudgetCap && pct >= 85
        ? { label: "Near Cap", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400", Icon: CircleDashed }
        : isBudgetCap
          ? { label: "On Track", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", Icon: CheckCircle2 }
          : settled
            ? { label: "Settled", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", Icon: CheckCircle2 }
            : partial
              ? { label: "Partial", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400", Icon: CircleDashed }
              : { label: "Due", cls: "bg-secondary text-foreground/80", Icon: CircleDashed };

  return (
    <Card className={`p-4 space-y-3 ${!bill.active || isPausedThisMonth ? "opacity-65" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-base truncate">{bill.name}</h3>
            <Badge className={`${status.cls} border-0 gap-1`}>
              <status.Icon className="w-3 h-3" />
              {status.label}
            </Badge>
          </div>
          <div className="text-xs text-muted-foreground mt-0.5 truncate">
            {bill.category}
            {bill.source ? ` · ${bill.source}` : ""}
            {bill.recurring ? " · Recurring Bill" : " · Category Budget"}
            {isPausedThisMonth && bill.pauseReason ? ` · ${bill.pauseReason}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {bill.recurring && (
            isPausedThisMonth ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1 text-emerald-600"
                onClick={() => {
                  budgetActions.resumeBill(bill.id);
                  toast.success(`Resumed ${bill.name}`);
                }}
              >
                <PlayCircle className="w-3.5 h-3.5" /> Resume
              </Button>
            ) : (
              <Popover open={pauseOpen} onOpenChange={setPauseOpen}>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-muted-foreground">
                    <PauseCircle className="w-3.5 h-3.5" /> Snooze
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-3 space-y-2.5 rounded-xl">
                  <p className="text-xs font-bold text-foreground">Snooze Recurring Bill</p>
                  <div className="flex flex-wrap gap-1">
                    {["Paused", "Hardship", "Travel", "Dispute"].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setPauseReason(r)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                          pauseReason === r ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Auto-resume month</Label>
                    <Input
                      type="month"
                      value={resumeMonth}
                      onChange={(e) => setResumeMonth(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    className="w-full h-8 text-xs rounded-lg"
                    onClick={() => {
                      budgetActions.pauseBill(bill.id, resumeMonth, pauseReason);
                      setPauseOpen(false);
                      toast.success(`Snoozed ${bill.name} until ${resumeMonth}`);
                    }}
                  >
                    Confirm Snooze
                  </Button>
                </PopoverContent>
              </Popover>
            )
          )}
          <BillMenu bill={bill} onEdit={onEdit} />
        </div>
      </div>

      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">
            {isBudgetCap ? "Spent / Cap" : t("bills.paidPlanned", appLanguage)}
          </div>
          <div className="text-lg font-bold">
            <span className={isBudgetCap && over ? "text-rose-600 dark:text-rose-400" : settled && !isBudgetCap ? "text-emerald-600" : "text-foreground"}>
              {fmt(paid, currency)}
            </span>
            <span className="text-muted-foreground font-medium"> / {fmt(bill.amount, currency)}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">
            {over ? (isBudgetCap ? "Over cap by" : t("bills.overpaidBy", appLanguage)) : t("bills.remaining", appLanguage)}
          </div>
          <div
            className={`text-sm font-semibold ${
              over
                ? isBudgetCap
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600"
                : remaining > 0
                  ? "text-amber-600"
                  : "text-foreground"
            }`}
          >
            {over ? fmt(paid - bill.amount, currency) : fmt(remaining, currency)}
          </div>
        </div>
      </div>

      <Progress
        value={pct}
        className={
          isBudgetCap && over
            ? "[&>div]:bg-rose-500"
            : isBudgetCap && pct >= 85
              ? "[&>div]:bg-amber-500"
              : settled
                ? "[&>div]:bg-emerald-500"
                : ""
        }
      />

      <div className="flex items-center justify-between">
        <button
          onClick={() => setOpen((v) => !v)}
          className="text-xs font-medium text-primary hover:underline"
        >
          {open ? t("bills.hideMatched", appLanguage) : t("bills.showMatched", appLanguage)} ({linked.length})
        </button>
        <LinkExpensePopover
          bill={bill}
          candidateTxs={candidateTxs}
          assignments={assignments}
          currency={currency}
        />
      </div>

      {open && (
        <div className="border-t border-border/60 pt-2 space-y-1.5">
          {linked.length === 0 ? (
            <div className="text-xs text-muted-foreground italic">No matched expenses yet.</div>
          ) : (
            linked.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate">{t.name || t.category}</div>
                  <div className="text-[11px] text-muted-foreground">{t.date}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-medium">{fmt(t.amount, currency)}</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    title="Unlink from this bill"
                    onClick={() => budgetActions.assignTxToBill(t.id, "")}
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </Card>
  );
});

function BillMenu({ bill, onEdit }: { bill: PlannedBill; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);

  return (
    <>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0">
          <MoreVertical className="w-4 h-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-1">
        <button
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
          onClick={() => {
            setOpen(false);
            onEdit();
          }}
        >
          <Pencil className="w-4 h-4" /> Edit
        </button>
        <button
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
          onClick={() => {
            setOpen(false);
            budgetActions.updateBill(bill.id, { active: !bill.active });
          }}
        >
          <CircleDashed className="w-4 h-4" /> {bill.active ? "Pause" : "Resume"}
        </button>
        <button
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent text-red-600"
          onClick={() => {
            setOpen(false);
            setShowDeleteAlert(true);
          }}
        >
          <Trash2 className="w-4 h-4" /> Delete
        </button>
      </PopoverContent>
    </Popover>

    <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete bill</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{bill.name}"? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-red-600 hover:bg-red-700 text-white"
            onClick={() => budgetActions.deleteBill(bill.id)}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

function LinkExpensePopover({
  bill,
  candidateTxs,
  assignments,
  currency,
}: {
  bill: PlannedBill;
  candidateTxs: Transaction[];
  assignments: Record<string, string>;
  currency: string;
}) {
  const [open, setOpen] = useState(false);
  // Available = not currently linked to *this* bill
  const options = candidateTxs.filter((t) => assignments[t.id] !== bill.id).slice(0, 100);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
          <Link2 className="w-3.5 h-3.5" /> Link expense
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2 max-h-72 overflow-y-auto">
        <div className="text-xs font-semibold text-muted-foreground px-1 mb-1">
          Assign an expense in this month
        </div>
        {options.length === 0 ? (
          <div className="text-xs text-muted-foreground p-2">No available expenses.</div>
        ) : (
          <div className="space-y-0.5">
            {options.map((t) => (
              <button
                key={t.id}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent text-left"
                onClick={() => {
                  budgetActions.assignTxToBill(t.id, bill.id);
                  setOpen(false);
                }}
              >
                <div className="min-w-0">
                  <div className="truncate">{t.name || t.category}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {t.date} · {t.category}
                  </div>
                </div>
                <span className="font-medium text-xs shrink-0">
                  {fmt(t.amount, currency)}
                </span>
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ── SearchableCategorySelect Helper ─────────────────────────────────────────
function SearchableCategorySelect({
  value,
  onChange,
  categories,
}: {
  value: string;
  onChange: (val: string) => void;
  categories: string[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  const filtered = useMemo(() => {
    if (!search.trim()) return categories;
    const q = search.toLowerCase().trim();
    return categories.filter((c) => c.toLowerCase().includes(q) || translateCategory(c, appLanguage).toLowerCase().includes(q));
  }, [categories, search, appLanguage]);

  return (
    <Popover modal={false} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center justify-between w-full bg-muted/50 border border-transparent rounded-2xl sm:rounded-xl h-12 sm:h-10 px-4 sm:px-3 font-semibold text-[15px] sm:text-sm text-foreground shadow-none transition-all cursor-pointer hover:border-primary/40 focus:border-primary/40"
        >
          <span className={value ? "text-foreground truncate font-semibold" : "text-muted-foreground truncate"}>
            {value ? translateCategory(value, appLanguage) : t("dialogs.selectCategory", appLanguage)}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50 ml-1 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[230px] sm:w-[260px] p-0 rounded-2xl border-border/80 bg-popover shadow-2xl z-[10000]"
        align="start"
      >
        <Command className="rounded-2xl overflow-hidden">
          <CommandInput
            placeholder={t("dialogs.searchCategory", appLanguage)}
            value={search}
            onValueChange={setSearch}
            className="h-10 text-xs"
          />
          <CommandList className="max-h-60 overflow-y-auto p-1.5 hide-scrollbar">
            {filtered.length === 0 && (
              <CommandEmpty className="p-3 text-center text-xs text-muted-foreground">
                No categories found.
              </CommandEmpty>
            )}
            <CommandGroup>
              {filtered.map((c) => (
                <CommandItem
                  key={c}
                  value={c}
                  onSelect={() => {
                    onChange(c);
                    setOpen(false);
                    setSearch("");
                  }}
                  className="flex items-center justify-between text-xs px-2.5 py-2 rounded-xl cursor-pointer hover:bg-accent/70 transition-colors"
                >
                  <span className="truncate">{translateCategory(c, appLanguage)}</span>
                  {value === c && <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-2" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ── Bill add/edit dialog ─────────────────────────────────────────────────
function BillDialog({
  open,
  onOpenChange,
  bill,
  currentMonth,
  categories,
  sources,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  bill: PlannedBill | null;
  currentMonth: string;
  categories: string[];
  sources: string[];
}) {
  const currency = useBudget((s) => s.currency);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const monthlyExpenseBudget = useBudget((s) => s.monthlyExpenseBudget);
  const allBills = useBudget((s) => s.plannedBills);

  const [name, setName] = useState(bill?.name ?? "");
  const [amount, setAmount] = useState(bill?.amount ? String(bill.amount) : "");
  const [category, setCategory] = useState(bill?.category ?? categories[0] ?? "");
  const [source, setSource] = useState(bill?.source ?? "");
  const [notes, setNotes] = useState(bill?.notes ?? "");
  const [autoMatch, setAutoMatch] = useState(bill?.autoMatch ?? true);
  const [recurring, setRecurring] = useState(bill?.recurring ?? false);

  // Reset form when opening for a different bill
  const key = bill?.id ?? "new";
  useEffect(() => {
    if (open) {
      setName(bill?.name ?? "");
      setAmount(bill?.amount ? String(bill.amount) : "");
      setCategory(bill?.category ?? categories[0] ?? "");
      setSource(bill?.source ?? "");
      setNotes(bill?.notes ?? "");
      setAutoMatch(bill?.autoMatch ?? true);
      setRecurring(bill?.recurring ?? false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, open]);

  // Budget allocation breakdown
  // Sum of active bill amounts in currentMonth except the one being edited
  const otherBillsTotal = useMemo(() => {
    return allBills
      .filter((b) => {
        if (!b.active || b.id === bill?.id) return false;
        if (b.recurring === undefined && b.month === undefined) return true;
        const bMonth = b.month || b.createdAt.slice(0, 7);
        if (b.recurring) return bMonth <= currentMonth;
        return bMonth === currentMonth;
      })
      .reduce((a, b) => a + b.amount, 0);
  }, [allBills, bill?.id, currentMonth]);

  const thisAmount = Number(amount) || 0;
  const allocatedTotal = otherBillsTotal + thisAmount;
  const unallocated = Math.max(0, monthlyExpenseBudget - allocatedTotal);
  const overBudget = allocatedTotal > monthlyExpenseBudget && monthlyExpenseBudget > 0;
  const thisPercent = monthlyExpenseBudget > 0 ? Math.min(100, (thisAmount / monthlyExpenseBudget) * 100) : 0;
  const otherPercent = monthlyExpenseBudget > 0 ? Math.min(100 - thisPercent, (otherBillsTotal / monthlyExpenseBudget) * 100) : 0;

  const save = () => {
    const amt = Number(amount) || 0;
    if (!name.trim() || amt <= 0 || !category) return;
    const payload = {
      name: name.trim(),
      amount: amt,
      category,
      source: source || undefined,
      notes: notes || undefined,
      autoMatch,
      active: bill?.active ?? true,
      month: bill?.month || currentMonth,
      recurring,
    };
    if (bill) budgetActions.updateBill(bill.id, payload);
    else budgetActions.addBill(payload);
    onOpenChange(false);
  };

  const inputCls = "bg-muted/50 border border-transparent rounded-2xl sm:rounded-xl h-12 sm:h-10 px-4 sm:px-3 text-[15px] sm:text-sm font-semibold text-foreground shadow-none transition-all placeholder:text-muted-foreground/70 placeholder:font-medium focus:border-primary/40 focus:bg-background";
  const labelCls = "text-[11px] sm:text-[10px] uppercase font-bold text-muted-foreground/75 tracking-wider block mb-1.5 sm:mb-1";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !top-0 !bottom-0 !translate-y-0 !rounded-none w-full max-w-none h-[100dvh] max-h-[100dvh] sm:h-auto sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[24px] sm:w-[calc(100vw-2rem)] sm:max-w-[500px] sm:max-h-[90dvh] overflow-hidden flex flex-col p-0 border-0 shadow-2xl [&>button]:hidden">

        {/* Mobile drag handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        {/* ── Scrollable body ── */}
        <div className="flex-1 overflow-y-auto hide-scrollbar px-5 sm:px-6 pt-4 pb-6 sm:pb-3">

        <DialogHeader className="text-left mb-5 sm:mb-3">
          <DialogTitle className="text-2xl sm:text-lg font-bold text-foreground tracking-tight">
            {bill ? t("bills.editItem", appLanguage) : t("bills.newItem", appLanguage)}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 sm:space-y-3.5">
          {/* Row 1: Name & Amount side-by-side on all screens */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-2.5">
            <div className="sm:col-span-7 space-y-1">
              <Label className={labelCls}>{t("bills.billName", appLanguage)}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rent, Groceries"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-5 space-y-1">
              <Label className={labelCls}>{t("bills.monthlyAmount", appLanguage)}</Label>
              <div className="relative">
                <span className="absolute left-3.5 sm:left-3 top-1/2 -translate-y-1/2 text-sm sm:text-xs font-bold text-muted-foreground pointer-events-none select-none">
                  {currency}
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  style={{ paddingLeft: `calc(1.5rem + ${currency.length}ch + 6px)` }}
                  className={`${inputCls} font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                />
              </div>
            </div>
          </div>

          {/* Row 2: Category & Source side-by-side on all screens */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-2.5">
            <div className={sources.length > 0 ? "sm:col-span-7 space-y-1" : "sm:col-span-12 space-y-1"}>
              <Label className={labelCls}>{t("dialogs.category", appLanguage)}</Label>
              <SearchableCategorySelect
                value={category}
                onChange={setCategory}
                categories={categories}
              />
            </div>
            {sources.length > 0 && (
              <div className="sm:col-span-5 space-y-1">
                <Label className={labelCls}>Source</Label>
                <Select value={source || "__none"} onValueChange={(v) => setSource(v === "__none" ? "" : v)}>
                  <SelectTrigger className={inputCls}>
                    <SelectValue placeholder={t("filters.allSources", appLanguage)} />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl shadow-xl">
                    <SelectItem value="__none">{t("filters.allSources", appLanguage)}</SelectItem>
                    {sources.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* ── Compact Budget Allocation Widget ── */}
          {monthlyExpenseBudget > 0 && (
            <div className="rounded-2xl bg-muted/40 border border-border/40 p-4 sm:p-3 space-y-2.5 sm:space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="h-4 w-4 sm:h-5 sm:w-5 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Zap className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-primary" strokeWidth={2.5} />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                    {t("bills.monthlyBudgetAllocation", appLanguage)}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold shrink-0">
                  <span className="text-muted-foreground font-medium text-[9px] sm:text-[10px]">
                    {overBudget ? t("bills.overBy", appLanguage) : t("bills.free", appLanguage)}:
                  </span>
                  <span className={overBudget ? "text-destructive" : "text-emerald-500 font-bold"}>
                    {formatMoney(overBudget ? allocatedTotal - monthlyExpenseBudget : unallocated, currency)}
                  </span>
                </div>
              </div>

              {/* Progress bar */}
              <div className="h-2 rounded-full bg-muted/80 overflow-hidden flex">
                <div
                  className="h-full bg-slate-400/50 transition-all duration-300"
                  style={{ width: `${otherPercent}%` }}
                  title={`Other bills: ${formatMoney(otherBillsTotal, currency)}`}
                />
                <div
                  className={`h-full transition-all duration-300 ${overBudget ? "bg-destructive" : "bg-primary"}`}
                  style={{ width: `${thisPercent}%` }}
                  title={`This item: ${formatMoney(thisAmount, currency)}`}
                />
              </div>

              {/* Legend micro-stats */}
              <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground px-0.5">
                <div className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary inline-block shrink-0" />
                  <span>{t("bills.thisItem", appLanguage)}: <strong className="text-foreground">{formatMoney(thisAmount, currency)}</strong></span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400/70 inline-block shrink-0" />
                  <span>{t("bills.otherBills", appLanguage)}: <strong className="text-foreground">{formatMoney(otherBillsTotal, currency)}</strong></span>
                </div>
                <div>
                  <span>Cap: <strong className="text-foreground">{formatMoney(monthlyExpenseBudget, currency)}</strong></span>
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1">
            <Label className={labelCls}>Notes</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (optional)..."
              className={inputCls}
            />
          </div>

          {/* Row 4: Side-by-side toggles */}
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
            {/* Recurring toggle */}
            <div className="flex items-center justify-between rounded-xl bg-muted/40 border border-border/40 px-3 py-2 sm:py-2.5 transition-colors hover:bg-muted/60 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-foreground truncate pr-1">
                Recurring
              </span>
              <Switch
                checked={recurring}
                onCheckedChange={setRecurring}
                className="scale-75 sm:scale-85 data-[state=checked]:bg-primary shrink-0"
              />
            </div>

            {/* Auto-match toggle */}
            <div className="flex items-center justify-between rounded-xl bg-muted/40 border border-border/40 px-3 py-2 sm:py-2.5 transition-colors hover:bg-muted/60 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-foreground truncate pr-1">
                Auto-match
              </span>
              <Switch
                checked={autoMatch}
                onCheckedChange={setAutoMatch}
                className="scale-75 sm:scale-85 data-[state=checked]:bg-primary shrink-0"
              />
            </div>
          </div>
        </div>{/* end space-y */}
        </div>{/* end scrollable body */}

        {/* ── Pinned compact footer ── */}
        <div className="shrink-0 flex items-center gap-3 px-5 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-3 border-t border-border/40 bg-background/95 backdrop-blur-sm">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="rounded-2xl sm:rounded-xl h-12 sm:h-10 px-5 sm:px-4 font-semibold hover:bg-destructive/10 hover:text-destructive text-muted-foreground transition-colors text-sm"
          >
            {t("actions.cancel", appLanguage)}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={save}
            disabled={!name.trim() || !Number(amount) || !category}
            className="flex-1 sm:flex-none sm:ml-auto rounded-2xl sm:rounded-xl h-12 sm:h-10 font-bold px-6 transition-all bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 text-sm"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>{bill ? t("actions.saveChanges", appLanguage) : t("bills.addBudgetItem", appLanguage)}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}