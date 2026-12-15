import { useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { budgetActions, formatMoney, useBudget } from "@/lib/budget-store";
import { toast } from "sonner";
import { Scale, CheckCircle2, ArrowRight } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  periodLabel: string;
  incomeVat: number;
  expenseVat: number;
  selfTaxVat: number;
  netPayable: number;
}

export function VatSettlementDialog({
  open,
  onOpenChange,
  periodLabel,
  incomeVat,
  expenseVat,
  selfTaxVat,
  netPayable,
}: Props) {
  const currency = useBudget((s) => s.currency);
  const sources = useBudget((s) => s.sources);
  const [selectedSource, setSelectedSource] = useState<string>("none");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const amountToPay = Math.max(0, Math.round(netPayable * 100) / 100);

  const handleRecordPayment = () => {
    if (amountToPay <= 0) {
      toast.info("No VAT payment required for this period.");
      onOpenChange(false);
      return;
    }

    setIsSubmitting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      budgetActions.addTransaction({
        type: "expense",
        date: today,
        name: `VAT Remittance • ${periodLabel}`,
        category: "Taxes",
        amount: amountToPay,
        notes: `Value Added Tax settlement for ${periodLabel}. Income VAT: ${formatMoney(incomeVat, currency)}, Expense VAT Credit: ${formatMoney(expenseVat, currency)}${selfTaxVat > 0 ? `, Self-Taxed VAT: ${formatMoney(selfTaxVat, currency)}` : ""}.`,
        source: selectedSource !== "none" ? selectedSource : undefined,
        vat: "no",
        isVatRemittance: true,
        vatSettlementPeriod: periodLabel,
      });

      toast.success("VAT Payment Recorded!", {
        description: `${formatMoney(amountToPay, currency)} logged under Taxes for ${periodLabel}.`,
      });
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to record payment");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[28px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[24px] sm:w-[calc(100vw-2rem)] sm:max-w-[440px] max-h-[92dvh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden">
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-[-4px] mb-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden" />

        <DialogHeader className="text-center sm:text-left space-y-1 mb-2">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Scale className="h-4 w-4" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
              Settle VAT • {periodLabel}
            </DialogTitle>
          </div>
          <p className="text-xs text-muted-foreground">
            Record your net VAT remittance payment to the tax authority for this period.
          </p>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {/* Summary Breakdown Box */}
          <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Income VAT (Collected):</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                +{formatMoney(incomeVat, currency)}
              </span>
            </div>

            {selfTaxVat > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground font-medium">Self-Taxed VAT (Reverse Charge):</span>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                  +{formatMoney(selfTaxVat, currency)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Expense VAT (Deductible Credit):</span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                -{formatMoney(expenseVat, currency)}
              </span>
            </div>

            <div className="pt-2 border-t border-border/60 flex items-center justify-between font-bold text-sm">
              <span className="text-foreground">Net Amount to Remit:</span>
              <span className="font-mono text-base text-amber-600 dark:text-amber-400">
                {formatMoney(amountToPay, currency)}
              </span>
            </div>
          </div>

          {/* Payment Account Source */}
          <div className="space-y-1.5 pt-1">
            <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Paid From (Account / Source)
            </Label>
            <Select value={selectedSource} onValueChange={setSelectedSource}>
              <SelectTrigger className="h-10 rounded-xl bg-muted/40 border-border/70 text-xs font-semibold">
                <SelectValue placeholder="Select account..." />
              </SelectTrigger>
              <SelectContent className="max-h-60 rounded-xl">
                <SelectItem value="none">None (Cash / Default)</SelectItem>
                {(sources || []).map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-xl bg-muted/30 p-2.5 text-[11px] text-muted-foreground flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              This will automatically add an expense of <strong>{formatMoney(amountToPay, currency)}</strong> under the <strong>Taxes</strong> category.
            </span>
          </div>
        </div>

        <DialogFooter className="mt-3 flex flex-row items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="flex-1 rounded-xl text-xs font-medium"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleRecordPayment}
            disabled={isSubmitting || amountToPay <= 0}
            className="flex-1 rounded-xl text-xs font-semibold cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Confirm Payment
            <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
