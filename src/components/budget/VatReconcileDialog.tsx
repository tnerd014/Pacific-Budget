import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatMoney, useBudget, getVatDetails, type Transaction } from "@/lib/budget-store";
import { formatDateForDisplay } from "@/lib/date-format";
import { Receipt, ArrowDownRight, ArrowUpRight, Scale } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  transaction: Transaction | null;
}

export function VatReconcileDialog({ open, onOpenChange, transaction }: Props) {
  const transactions = useBudget((s) => s.transactions);
  const vatRate = useBudget((s) => s.vatRate);
  const currency = useBudget((s) => s.currency);
  const dateDisplayFormat = useBudget((s: any) => s.dateDisplayFormat) || "dd/MM/yyyy";

  // Look up latest version of transaction from store
  const currentTx = transaction ? transactions.find((t) => t.id === transaction.id) : null;

  if (!currentTx) return null;

  const vDetails = getVatDetails(currentTx.amount, currentTx.vat, vatRate);
  const isIncome = currentTx.type === "income";
  const isReverse = vDetails.vatMode === "reverse";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[28px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[24px] sm:w-[calc(100vw-2rem)] sm:max-w-[420px] max-h-[92dvh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden">
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-[-4px] mb-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden" />

        <DialogHeader className="text-center sm:text-left space-y-1 mb-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle className="text-lg sm:text-xl font-bold text-foreground tracking-tight flex items-center gap-2">
              <Receipt className="w-5 h-5 text-primary" />
              Transaction VAT Details
            </DialogTitle>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase ${
                isIncome
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                  : isReverse
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                  : "bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/20"
              }`}
            >
              {isIncome ? "Income VAT" : isReverse ? "Self-Taxed VAT" : "Expense VAT Credit"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {currentTx.name} &bull; {formatDateForDisplay(currentTx.date, dateDisplayFormat)}
          </p>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          {/* Stat cards grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <div className="text-muted-foreground text-[10px] font-bold uppercase tracking-wider">Gross Total</div>
              <div className="font-extrabold text-sm sm:text-base text-foreground mt-0.5">
                {formatMoney(vDetails.totalAmount, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <div className="text-muted-foreground text-[10px] font-bold uppercase tracking-wider">Net Taxable Base</div>
              <div className="font-extrabold text-sm sm:text-base text-foreground mt-0.5">
                {formatMoney(vDetails.baseAmount, currency)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground font-medium">VAT Mode:</span>
              <span className="font-bold text-foreground capitalize">
                {vDetails.vatMode === "yes"
                  ? "+ VAT (Exclusive)"
                  : vDetails.vatMode === "add"
                  ? "Inc. VAT (Inclusive)"
                  : vDetails.vatMode === "reverse"
                  ? "Self-Tax (Reverse Charge)"
                  : "No VAT"}
              </span>
            </div>

            <div className="flex items-center justify-between pt-1.5 border-t border-border/50">
              <span className="text-muted-foreground font-medium">Standard Rate:</span>
              <span className="font-semibold text-foreground">{(vatRate * 100).toFixed(1)}%</span>
            </div>

            <div className="flex items-center justify-between pt-1.5 border-t border-border/50">
              <span className="text-foreground font-bold">Calculated VAT Amount:</span>
              <span
                className={`font-mono text-sm font-bold ${
                  isIncome
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isReverse
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-blue-600 dark:text-blue-400"
                }`}
              >
                {isIncome ? "+" : isReverse ? "+" : "-"}
                {formatMoney(vDetails.vatAmount, currency)}
              </span>
            </div>
          </div>

          {/* Impact Description Card */}
          <div
            className={`rounded-xl p-3 text-xs leading-relaxed border ${
              isIncome
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-900 dark:text-emerald-200"
                : isReverse
                ? "bg-amber-500/10 border-amber-500/20 text-amber-900 dark:text-amber-200"
                : "bg-blue-500/10 border-blue-500/20 text-blue-900 dark:text-blue-200"
            }`}
          >
            <div className="flex items-start gap-2">
              {isIncome ? (
                <ArrowDownRight className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : isReverse ? (
                <Scale className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              ) : (
                <ArrowUpRight className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              )}
              <div>
                {isIncome ? (
                  <p>
                    <strong>Income VAT (Collected):</strong> This tax was collected from your client on your sales. It
                    belongs to the tax authority and increases your net VAT liability.
                  </p>
                ) : isReverse ? (
                  <p>
                    <strong>Self-Taxed VAT (Reverse Charge):</strong> This purchase had no tax itemized by the supplier.
                    Under reverse charge rules, you self-declare this tax to remit to the tax authority.
                  </p>
                ) : (
                  <p>
                    <strong>Expense VAT (Deductible Input Credit):</strong> You paid this tax to a supplier on a business
                    purchase. It serves as an <strong>Input Tax Credit</strong> that directly reduces the VAT you owe.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" className="w-full text-xs font-semibold cursor-pointer" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
