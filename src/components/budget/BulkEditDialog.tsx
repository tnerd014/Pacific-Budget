import { useEffect, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { PencilLine, Receipt, AlertCircle } from "lucide-react";
import { budgetActions, useBudget, type Transaction, type TxType, type VatValue } from "@/lib/budget-store";
import { t, translateCategory } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  selectedIds: string[];
  onSuccess: () => void;
}

interface BulkFormData {
  updateType: boolean;
  type: TxType;
  updateDate: boolean;
  date: string;
  updateCategory: boolean;
  category: string;
  updateVat: boolean;
  vat: VatValue;
  updateNotes: boolean;
  notes: string;
}

export function BulkEditDialog({ open, onOpenChange, selectedIds, onSuccess }: Props) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const transactions = useBudget((s) => s.transactions);
  const vatRate = useBudget((s) => s.vatRate);
  const vatEnabledTypes = useBudget((s) => s.vatEnabledTypes);
  const incomeCategories = useBudget((s) => s.incomeCategories);
  const expenseCategories = useBudget((s) => s.expenseCategories);
  const transferCategories = useBudget((s) => s.transferCategories);
  const advanceCategories = useBudget((s) => s.advanceCategories);
  const reimbursementCategories = useBudget((s) => s.reimbursementCategories);

  const selectedTxs = useMemo(() => {
    return transactions.filter((t) => selectedIds.includes(t.id));
  }, [transactions, selectedIds]);

  const allIncome = selectedTxs.length > 0 && selectedTxs.every((t) => t.type === "income");
  const allExpense = selectedTxs.length > 0 && selectedTxs.every((t) => t.type === "expense");
  const allTransfer = selectedTxs.length > 0 && selectedTxs.every((t) => t.type === "transfer");
  const allAdvance = selectedTxs.length > 0 && selectedTxs.every((t) => t.type === "advance");
  const allReimbursement = selectedTxs.length > 0 && selectedTxs.every((t) => t.type === "reimbursement");
  const isMixedType = !allIncome && !allExpense && !allTransfer && !allAdvance && !allReimbursement;

  const { register, handleSubmit, control, watch, reset, setValue } = useForm<BulkFormData>({
    defaultValues: {
      updateType: false,
      type: "expense",
      updateDate: false,
      date: new Date().toISOString().slice(0, 10),
      updateCategory: false,
      category: "",
      updateVat: false,
      vat: false,
      updateNotes: false,
      notes: "",
    }
  });

  const watchUpdateType = watch("updateType");
  const watchType = watch("type");
  const watchUpdateDate = watch("updateDate");
  const watchUpdateCategory = watch("updateCategory");
  const watchUpdateVat = watch("updateVat");
  const watchUpdateNotes = watch("updateNotes");

  useEffect(() => {
    if (open) {
      reset({
        updateType: false,
        type: allIncome ? "income" : "expense",
        updateDate: false,
        date: new Date().toISOString().slice(0, 10),
        updateCategory: false,
        category: "",
        updateVat: false,
        vat: false,
        updateNotes: false,
        notes: "",
      });
    }
  }, [open, selectedIds, allIncome, reset]);

  const activeType = useMemo(() => {
    if (watchUpdateType) return watchType;
    if (allIncome) return "income";
    if (allExpense) return "expense";
    if (allTransfer) return "transfer";
    if (allAdvance) return "advance";
    if (allReimbursement) return "reimbursement";
    return null;
  }, [watchUpdateType, watchType, allIncome, allExpense, allTransfer, allAdvance, allReimbursement]);

  const categories = useMemo(() => {
    if (!activeType) return [];
    const list = activeType === "income" ? incomeCategories : 
                 activeType === "expense" ? expenseCategories :
                 activeType === "transfer" ? transferCategories :
                 activeType === "advance" ? advanceCategories : reimbursementCategories;
    return list.slice().sort((a, b) => a.localeCompare(b));
  }, [activeType, incomeCategories, expenseCategories, transferCategories, advanceCategories, reimbursementCategories]);

  const isVatApplicable = activeType ? !!vatEnabledTypes?.[activeType] : true;

  const onSubmit = (data: BulkFormData) => {
    const patch: Partial<Transaction> = {};

    if (data.updateType) patch.type = data.type;
    if (data.updateDate) patch.date = data.date;
    if (data.updateCategory && data.category) patch.category = data.category;
    if (data.updateNotes) patch.notes = data.notes;
    
    if (data.updateVat) {
      patch.vat = isVatApplicable ? (data.vat || "no") : "no";
    } else if (data.updateType && !vatEnabledTypes?.[data.type]) {
      patch.vat = "no";
    }

    if (Object.keys(patch).length > 0) {
      budgetActions.bulkUpdateTransactions(selectedIds, patch);
    }
    
    onSuccess();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[28px] sm:w-[calc(100vw-2rem)] sm:max-w-[440px] max-h-[95dvh] sm:max-h-[90dvh] overflow-y-auto hide-scrollbar p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden">
        
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-[-4px] mb-4 h-1 w-10 rounded-full bg-muted/60 sm:hidden" />

        <DialogHeader className="text-left space-y-0.5 pr-8 mb-4">
          <DialogTitle className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
            Bulk Edit Transactions
          </DialogTitle>
          <p className="text-[11.5px] font-medium text-muted-foreground">
            Update {selectedIds.length} selected transactions. Checked fields will be updated.
          </p>
        </DialogHeader>

        <form id="bulk-edit-form" onSubmit={handleSubmit(onSubmit)} className="grid gap-4 mt-2">
          {/* Field 1: Transaction Type */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border/50 p-3 bg-secondary/10">
            <div className="flex items-center gap-3">
              <Controller
                name="updateType"
                control={control}
                render={({ field }) => (
                  <Checkbox 
                    id="bulk-update-type" 
                    checked={field.value} 
                    onCheckedChange={(checked) => {
                      field.onChange(checked);
                      if (checked) {
                        setValue("updateCategory", false);
                        setValue("category", "");
                      }
                    }} 
                  />
                )}
              />
              <Label htmlFor="bulk-update-type" className="text-xs font-bold text-foreground cursor-pointer">
                Change Transaction Type
              </Label>
            </div>
            {watchUpdateType && (
              <div className="pl-7 mt-1">
                <Controller
                  name="type"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={(v) => {
                      field.onChange(v as TxType);
                      setValue("category", "");
                    }}>
                      <SelectTrigger className="bg-card border border-border/80 rounded-xl h-10 font-semibold text-foreground shadow-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="expense">Expense</SelectItem>
                        <SelectItem value="income">Income</SelectItem>
                        <SelectItem value="transfer">Transfer</SelectItem>
                        <SelectItem value="advance">Advance</SelectItem>
                        <SelectItem value="reimbursement">Reimbursement</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            )}
          </div>

          {/* Field 2: Date */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border/50 p-3 bg-secondary/10">
            <div className="flex items-center gap-3">
              <Controller
                name="updateDate"
                control={control}
                render={({ field }) => (
                  <Checkbox id="bulk-update-date" checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
              <Label htmlFor="bulk-update-date" className="text-xs font-bold text-foreground cursor-pointer">
                Change Date
              </Label>
            </div>
            {watchUpdateDate && (
              <div className="pl-7 mt-1">
                <Input 
                  type="date" 
                  {...register("date")}
                  className="bg-card border border-border/80 rounded-xl h-10 font-semibold text-foreground shadow-none" 
                />
              </div>
            )}
          </div>

          {/* Field 3: Category */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border/50 p-3 bg-secondary/10">
            <div className="flex items-center gap-3">
              <Controller
                name="updateCategory"
                control={control}
                render={({ field }) => (
                  <Checkbox 
                    id="bulk-update-category" 
                    checked={field.value} 
                    disabled={isMixedType && !watchUpdateType}
                    onCheckedChange={field.onChange} 
                  />
                )}
              />
              <Label 
                htmlFor="bulk-update-category" 
                className={`text-xs font-bold text-foreground cursor-pointer ${isMixedType && !watchUpdateType ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                Change Category
              </Label>
            </div>
            {isMixedType && !watchUpdateType ? (
              <div className="pl-7 text-[10px] text-amber-600 flex items-center gap-1.5 mt-1 font-medium">
                <AlertCircle className="h-3.5 w-3.5" />
                Change Transaction Type to enable category bulk editing.
              </div>
            ) : (
              watchUpdateCategory && (
                <div className="pl-7 mt-1">
                  <Controller
                    name="category"
                    control={control}
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="bg-card border border-border/80 rounded-xl h-10 font-semibold text-foreground shadow-none">
                          <SelectValue placeholder="Select Category" />
                        </SelectTrigger>
                        <SelectContent className="max-h-56 rounded-xl shadow-xl">
                          {categories.map((c) => (
                            <SelectItem key={c} value={c}>{translateCategory(c, appLanguage)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              )
            )}
          </div>

          {/* Field 4: VAT */}
          {isVatApplicable && (
            <div className="flex flex-col gap-2 rounded-2xl border border-border/50 p-3 bg-secondary/10">
              <div className="flex items-center gap-3">
                <Controller
                  name="updateVat"
                  control={control}
                  render={({ field }) => (
                    <Checkbox id="bulk-update-vat" checked={field.value} onCheckedChange={field.onChange} />
                  )}
                />
                <Label htmlFor="bulk-update-vat" className="text-xs font-bold text-foreground cursor-pointer">
                  Change VAT Status
                </Label>
              </div>
              {watchUpdateVat && (
                <div className="pl-7 mt-1 flex flex-col gap-2 rounded-xl bg-card border border-border/80 p-2.5">
                  <div className="text-[12px] font-bold text-foreground flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5 text-primary" /> VAT Mode ({(vatRate * 100).toFixed(1)}%)
                  </div>
                  <Controller
                    name="vat"
                    control={control}
                    render={({ field }) => {
                      const val = field.value === true ? "add" : field.value === false ? "no" : (field.value || "no");
                      return (
                        <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/60">
                          <button
                            type="button"
                            onClick={() => field.onChange("no")}
                            className={`flex-1 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                              val === "no"
                                ? "bg-muted text-foreground font-bold shadow-xs border border-border/50"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            No VAT
                          </button>
                          <button
                            type="button"
                            onClick={() => field.onChange("yes")}
                            className={`flex-1 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                              val === "yes"
                                ? "bg-primary text-primary-foreground font-bold shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            + VAT
                          </button>
                          <button
                            type="button"
                            onClick={() => field.onChange("add")}
                            className={`flex-1 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                              val === "add"
                                ? "bg-emerald-600 text-white font-bold shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Inc. VAT
                          </button>
                          <button
                            type="button"
                            onClick={() => field.onChange("reverse")}
                            className={`flex-1 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                              val === "reverse"
                                ? "bg-amber-600 text-white font-bold shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Self-Tax
                          </button>
                        </div>
                      );
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Field 5: Notes */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border/50 p-3 bg-secondary/10">
            <div className="flex items-center gap-3">
              <Controller
                name="updateNotes"
                control={control}
                render={({ field }) => (
                  <Checkbox id="bulk-update-notes" checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
              <Label htmlFor="bulk-update-notes" className="text-xs font-bold text-foreground cursor-pointer">
                Change Notes
              </Label>
            </div>
            {watchUpdateNotes && (
              <div className="pl-7 mt-1">
                <Textarea 
                  {...register("notes")} 
                  rows={2} 
                  placeholder="Leave blank to clear notes, or write new ones"
                  className="bg-card border border-border/80 rounded-xl font-medium text-foreground shadow-none resize-none" 
                />
              </div>
            )}
          </div>
        </form>

        <DialogFooter className="mt-5 flex flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button 
            form="bulk-edit-form"
            type="submit" 
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground rounded-full h-11 text-[14px] font-bold shadow-md flex items-center justify-center gap-2"
          >
            <PencilLine className="h-4.5 w-4.5" />
            Apply Changes
          </Button>
          <Button 
            variant="ghost" 
            onClick={() => onOpenChange(false)} 
            className="w-full h-9 text-[11px] font-bold text-muted-foreground/70 hover:bg-transparent hover:text-foreground"
          >
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
