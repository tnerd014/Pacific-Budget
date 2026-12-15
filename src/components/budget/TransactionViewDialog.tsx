import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Pencil,
  Trash2,
  Calendar,
  Tag,
  Wallet,
  FileText,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  Receipt,
  Percent,
  X,
} from "lucide-react";
import { formatMoney, getVatDetails, useBudget, type Transaction } from "@/lib/budget-store";
import { formatDateForDisplay } from "@/lib/date-format";
import { t as translate, translateCategory } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  transaction: Transaction | null;
  onEdit: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
}

export function TransactionViewDialog({ open, onOpenChange, transaction, onEdit, onDelete }: Props) {
  const currency = useBudget((s) => s.currency);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const vatRate = useBudget((s) => s.vatRate);
  const dateDisplayFormat = useBudget((s: any) => s.dateDisplayFormat) || "dd/MM/yyyy";

  if (!transaction) return null;
  const t = transaction;

  const details = getVatDetails(t.amount, t.vat, vatRate);

  const getTypeBadge = () => {
    switch (t.type) {
      case "income":
        return {
          label: "Income",
          icon: ArrowUpRight,
          badgeClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800",
          amountClass: "text-emerald-600 dark:text-emerald-400",
          heroBg: "bg-emerald-500/10 border-emerald-500/20",
          sign: "+",
        };
      case "expense":
        return {
          label: "Expense",
          icon: ArrowDownLeft,
          badgeClass: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400 border-red-200 dark:border-red-800",
          amountClass: "text-red-600 dark:text-red-400",
          heroBg: "bg-red-500/10 border-red-500/20",
          sign: "−",
        };
      case "transfer":
        return {
          label: "Transfer",
          icon: ArrowRightLeft,
          badgeClass: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400 border-blue-200 dark:border-blue-800",
          amountClass: "text-blue-600 dark:text-blue-400",
          heroBg: "bg-blue-500/10 border-blue-500/20",
          sign: "",
        };
      case "advance":
        return {
          label: "Advance",
          icon: Wallet,
          badgeClass: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400 border-amber-200 dark:border-amber-800",
          amountClass: "text-amber-600 dark:text-amber-400",
          heroBg: "bg-amber-500/10 border-amber-500/20",
          sign: "",
        };
      case "reimbursement":
        return {
          label: "Reimbursement",
          icon: Wallet,
          badgeClass: "bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-400 border-purple-200 dark:border-purple-800",
          amountClass: "text-purple-600 dark:text-purple-400",
          heroBg: "bg-purple-500/10 border-purple-500/20",
          sign: "+",
        };
      default:
        return {
          label: t.type,
          icon: Receipt,
          badgeClass: "bg-muted text-muted-foreground border-border",
          amountClass: "text-foreground",
          heroBg: "bg-muted/30 border-border/50",
          sign: "",
        };
    }
  };

  const config = getTypeBadge();
  const IconComponent = config.icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[28px] sm:w-[calc(100vw-2rem)] sm:max-w-[500px] max-h-[95dvh] sm:max-h-[90dvh] overflow-hidden flex flex-col p-0 border-0 shadow-2xl [&>button]:hidden">
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        {/* ── Scrollable Body ── */}
        <div className="flex-1 overflow-y-auto hide-scrollbar px-5 sm:px-6 pt-3 pb-4">
          <DialogHeader className="text-left space-y-2 mb-3 border-b border-border/60 pb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight break-words leading-snug">
                  {t.name}
                </DialogTitle>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  Transaction Details
                </p>
              </div>

              {/* Single Top-Right Close Button */}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-8 px-3 rounded-full bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                aria-label="Close dialog"
              >
                <X className="h-3.5 w-3.5" />
                Close
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${config.badgeClass} shrink-0`}
              >
                <IconComponent className="h-3 w-3" />
                {config.label}
              </span>
            </div>
          </DialogHeader>

          {/* ── Hero Amount Banner ── */}
          <div className={`my-3 p-3.5 sm:p-4 rounded-2xl border text-center ${config.heroBg}`}>
            <div className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground mb-1">
              Amount
            </div>
            <div className={`text-2xl sm:text-3xl font-extrabold font-mono tracking-tight break-all ${config.amountClass}`}>
              {config.sign}{formatMoney(t.amount, currency)}
            </div>
          </div>

          {/* ── Transaction Info Cards Grid ── */}
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              {/* Date */}
              <div className="p-3 rounded-xl bg-muted/30 border border-border/50 min-w-0">
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium mb-1 text-[11px]">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>Date</span>
                </div>
                <div className="font-semibold text-foreground break-words text-xs">
                  {formatDateForDisplay(t.date, dateDisplayFormat)}
                </div>
              </div>

              {/* Category */}
              <div className="p-3 rounded-xl bg-muted/30 border border-border/50 min-w-0">
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium mb-1 text-[11px]">
                  <Tag className="h-3.5 w-3.5 shrink-0" />
                  <span>Category</span>
                </div>
                <div className="font-semibold text-foreground break-words text-xs">
                  {t.category ? translateCategory(t.category, appLanguage) : "Uncategorized"}
                </div>
              </div>
            </div>

            {/* Account / Source */}
            {(t.source || t.destinationSource) && (
              <div className="p-3 rounded-xl bg-muted/30 border border-border/50 min-w-0">
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium mb-1 text-[11px]">
                  <Wallet className="h-3.5 w-3.5 shrink-0" />
                  <span>Account Source</span>
                </div>
                <div className="font-semibold text-foreground break-words text-xs">
                  {t.type === "transfer" ? (
                    <span>
                      {t.source || "Default Account"} &rarr; {t.destinationSource || "Destination Account"}
                    </span>
                  ) : (
                    <span>{t.source || "Default Account"}</span>
                  )}
                </div>
              </div>
            )}

            {/* VAT Details */}
            <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium text-[11px]">
                  <Percent className="h-3.5 w-3.5 shrink-0" />
                  <span>VAT Information</span>
                </div>
                <span className="font-bold text-[10px] uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                  {details.hasVat
                    ? details.vatMode === "reverse"
                      ? "SELF-TAX (REVERSE)"
                      : details.vatMode === "yes"
                      ? "+ VAT (EXCLUSIVE)"
                      : "INC. VAT (INCLUSIVE)"
                    : "NO VAT"}
                </span>
              </div>
              {details.hasVat && (
                <div className="pt-2 border-t border-border/40 grid grid-cols-3 gap-2 text-[11px]">
                  <div className="min-w-0">
                    <div className="text-muted-foreground text-[10px]">Net</div>
                    <div className="font-mono font-medium truncate">{formatMoney(details.baseAmount, currency)}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted-foreground text-[10px]">VAT ({vatRate * 100}%)</div>
                    <div className="font-mono font-medium truncate">{formatMoney(details.vatAmount, currency)}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted-foreground text-[10px]">Total</div>
                    <div className="font-mono font-semibold truncate">{formatMoney(details.totalAmount, currency)}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            {t.notes && (
              <div className="p-3 rounded-xl bg-muted/30 border border-border/50">
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium mb-1 text-[11px]">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>Notes</span>
                </div>
                <p className="text-foreground text-xs whitespace-pre-wrap break-words leading-relaxed">
                  {t.notes}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ── Sticky Bottom Footer Bar: Delete (Left), Edit (Right) ── */}
        <div className="shrink-0 p-4 sm:px-6 border-t border-border/60 bg-muted/20 flex items-center justify-between gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/30 shrink-0 text-xs px-4 h-9 font-semibold"
            onClick={() => {
              onOpenChange(false);
              onDelete(t);
            }}
          >
            <Trash2 className="h-4 w-4 mr-1.5" />
            Delete
          </Button>

          <Button
            type="button"
            size="sm"
            className="gap-1.5 text-xs px-5 h-9 font-semibold shrink-0"
            onClick={() => {
              onOpenChange(false);
              onEdit(t);
            }}
          >
            <Pencil className="h-4 w-4" />
            Edit Transaction
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
