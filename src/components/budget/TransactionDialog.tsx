import { useEffect, useRef, useState, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { PlusCircle, Camera, CalendarIcon, Loader2, Plus, AlertCircle, ChevronsUpDown, Check, Receipt, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import type { FieldErrors } from "react-hook-form";
import { budgetActions, formatMoney, useBudget, getVatDetails, type Transaction, type TxType, type VatValue, type TransactionSplit } from "@/lib/budget-store";
import { formatDateForDisplay } from "@/lib/date-format";
import type { ParsedShareTransaction } from "@/lib/share-intent";
import { haptic } from "@/lib/haptics";
import { t, translateCategory } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing?: Transaction | null;
  defaultType?: TxType;
  initialReceiptFile?: File | null;
  /** Pre-parsed data from voice entry — skips OCR/AI scanning entirely */
  initialVoiceData?: ParsedShareTransaction | null;
}

interface FormData {
  type: TxType;
  date: string;
  name: string;
  category: string;
  subCategory?: string;
  amount: string;
  notes: string;
  source: string;
  destinationSource: string;
  vat: VatValue;
}

function SearchableCategorySelect({
  value,
  onChange,
  categories,
  hasError,
}: {
  value: string;
  onChange: (val: string) => void;
  categories: string[];
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const appLanguage = useBudget((s: any) => s.appLanguage || "en-US");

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
          className={`flex items-center justify-between w-full bg-muted/50 border rounded-2xl sm:rounded-xl h-12 sm:h-10 px-4 sm:px-3 font-semibold text-[15px] sm:text-sm text-foreground shadow-none transition-all cursor-pointer ${
            hasError ? "border-red-500 ring-2 ring-red-500/20 bg-red-500/5" : "border-transparent focus:border-primary/40"
          }`}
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
            {filtered.length === 0 && !search.trim() && (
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
            {search.trim() && !categories.some((c) => c.toLowerCase() === search.trim().toLowerCase()) && (
              <CommandGroup heading="Custom Category">
                <CommandItem
                  value={search.trim()}
                  onSelect={() => {
                    onChange(search.trim());
                    setOpen(false);
                    setSearch("");
                  }}
                  className="flex items-center gap-2 text-xs px-2.5 py-2 rounded-xl cursor-pointer hover:bg-primary/10 text-primary font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="truncate">Use &quot;{search.trim()}&quot;</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function TransactionDialog({ open, onOpenChange, editing, defaultType = "expense", initialReceiptFile, initialVoiceData }: Props) {
  const currency = useBudget((s: any) => s.currency);
  const vatRate = useBudget((s: any) => s.vatRate);
  const vatEnabledTypes = useBudget((s: any) => s.vatEnabledTypes);
  const dateDisplayFormat = useBudget((s: any) => s.dateDisplayFormat || "dd/MM/yyyy");
  const incomeCategories = useBudget((s: any) => s.incomeCategories);
  const expenseCategories = useBudget((s: any) => s.expenseCategories);
  const transferCategories = useBudget((s: any) => s.transferCategories);
  const advanceCategories = useBudget((s: any) => s.advanceCategories);
  const reimbursementCategories = useBudget((s: any) => s.reimbursementCategories);
  const sources = useBudget((s: any) => s.sources);
  const appLanguage = useBudget((s: any) => s.appLanguage || "en-US");
  const aiKeys = useBudget((s: any) => s.aiKeys || []);
  const defaultAiKey = aiKeys.find((k: any) => k.isDefault) || aiKeys[0] || null;
  const legacyAiApiKey = useBudget((s: any) => s.aiApiKey);
  const aiApiKey = defaultAiKey?.key || legacyAiApiKey || "";
  const aiReceiptMode = useBudget((s: any) => s.aiReceiptMode);
  const enableSubcategories = useBudget((s: any) => s.enableSubcategories);
  const subcategoriesMap = useBudget((s: any) => s.subcategories || {});
  const enableSplitTransactions = useBudget((s: any) => s.enableSplitTransactions);

  const [splits, setSplits] = useState<TransactionSplit[]>([]);
  const [isSplitMode, setIsSplitMode] = useState(false);

  const [isParsingReceipt, setIsParsingReceipt] = useState(false);
  const [scanStatusText, setScanStatusText] = useState("Scanning receipt...");
  const [processedFile, setProcessedFile] = useState<File | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // State for Add Source mini dialog
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [targetSourceField, setTargetSourceField] = useState<"source" | "destinationSource">("source");

  const handleSourceSelect = (field: "source" | "destinationSource", val: string, onChange: (v: string) => void) => {
    if (val === "__add_new_source__") {
      setTargetSourceField(field);
      setNewSourceName("");
      setAddSourceOpen(true);
      return;
    }
    onChange(val);
  };

  const getInitialStatusText = (mode: string) => {
    if (mode === "local") return "Scanning receipt offline (Local OCR)...";
    if (mode === "always") return "Scanning receipt with Cloud AI Vision...";
    return "Scanning receipt offline...";
  };

  const parseFile = (file: File) => {
    if (aiReceiptMode === "off") {
      toast.error("Receipt scanning is disabled.", { description: "Enable it in Settings → AI." });
      return;
    }
    setProcessedFile(file);
    reset({ type: defaultType, date: new Date().toISOString().slice(0, 10), name: "", category: "", subCategory: "", amount: "", notes: "", source: "none", destinationSource: "none", vat: false });
    import("@/lib/ai-receipt").then(async ({ parseReceiptWithMode }) => {
      const mode = aiReceiptMode || "hybrid";
      const initialStatus = getInitialStatusText(mode);
      setScanStatusText(initialStatus);
      setIsParsingReceipt(true);
      await new Promise((r) => setTimeout(r, 50));
      parseReceiptWithMode(file, mode, aiApiKey, incomeCategories, expenseCategories, (msg) => {
        setScanStatusText(msg);
      })
        .then((parsed) => {
          reset({ type: parsed.type, date: parsed.date, name: parsed.name, category: parsed.category, subCategory: "", amount: String(parsed.amount), notes: parsed.notes ?? "", source: "none", destinationSource: "none", vat: false });
          toast.success("Receipt scanned!", { description: `Detected: ${parsed.name} (${currency}${parsed.amount})` });
        })
        .catch((err) => { toast.error("Scan Unsuccessful", { description: err instanceof Error && !err.message.includes("[object") ? err.message : "Could not read receipt details clearly. Please check image lighting or enter details manually." }); })
        .finally(() => setIsParsingReceipt(false));
    });
  };

  const { register, handleSubmit, control, watch, reset, setValue, formState: { errors } } = useForm<FormData>({
    defaultValues: {
      type: defaultType,
      date: new Date().toISOString().slice(0, 10),
      name: "",
      category: "",
      subCategory: "",
      amount: "",
      notes: "",
      source: "none",
      destinationSource: "none",
      vat: false,
    }
  });

  const watchType = watch("type");
  const watchCategory = watch("category");
  const watchVat = watch("vat");
  const watchAmount = watch("amount");
  const watchDate = watch("date");
  const typeHasVat = !!vatEnabledTypes?.[watchType];

  const rawNumAmount = parseFloat(watchAmount || "0");
  const currentNumAmount = isNaN(rawNumAmount) ? 0 : Math.abs(rawNumAmount);
  const liveVatInfo = getVatDetails(currentNumAmount, watchVat, vatRate);

  const availableSubcategories = useMemo(() => {
    if (!watchCategory || !subcategoriesMap[watchCategory]) return [];
    return subcategoriesMap[watchCategory];
  }, [watchCategory, subcategoriesMap]);

  const addSplitItem = () => {
    setSplits((prev) => [
      ...prev,
      { category: watchCategory || categories[0] || "General", amount: 0, notes: "" },
    ]);
  };

  const updateSplitItem = (index: number, patch: Partial<TransactionSplit>) => {
    setSplits((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const removeSplitItem = (index: number) => {
    setSplits((prev) => prev.filter((_, i) => i !== index));
  };

  const totalSplitsAmount = useMemo(() => {
    return splits.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  }, [splits]);

  const syncAmountFromSplits = () => {
    if (splits.length > 0) {
      setValue("amount", totalSplitsAmount.toFixed(2));
    }
  };

  useEffect(() => {
    if (!open) {
      setProcessedFile(null);
      return;
    }
    if (editing) {
      setSplits(editing.splits && editing.splits.length > 0 ? [...editing.splits] : []);
      setIsSplitMode(Boolean(editing.splits && editing.splits.length > 0));
      reset({
        type: editing.type,
        date: editing.date,
        name: editing.name,
        category: editing.category,
        subCategory: editing.subCategory ?? "",
        amount: String(editing.amount),
        notes: editing.notes ?? "",
        source: editing.source ?? "none",
        destinationSource: editing.destinationSource ?? "none",
        vat: editing.vat ?? (vatEnabledTypes?.[editing.type] ? (editing.type === "income" ? "yes" : "add") : "no"),
      });
    } else if (initialVoiceData) {
      setSplits([]);
      setIsSplitMode(false);
      reset({
        type: initialVoiceData.type,
        date: initialVoiceData.date,
        name: initialVoiceData.name,
        category: initialVoiceData.category,
        subCategory: "",
        amount: initialVoiceData.amount > 0 ? String(initialVoiceData.amount) : "",
        notes: initialVoiceData.notes ?? "",
        source: "none",
        destinationSource: "none",
        vat: vatEnabledTypes?.[initialVoiceData.type] ? (initialVoiceData.type === "income" ? "yes" : "add") : "no",
      });
    } else {
      setSplits([]);
      setIsSplitMode(false);
      if (initialReceiptFile && initialReceiptFile !== processedFile) {
        setProcessedFile(initialReceiptFile);
        reset({
          type: defaultType,
          date: new Date().toISOString().slice(0, 10),
          name: "",
          category: "",
          subCategory: "",
          amount: "",
          notes: "",
          source: "none",
          destinationSource: "none",
          vat: vatEnabledTypes?.[defaultType] ? (defaultType === "income" ? "yes" : "add") : "no",
        });

        if (aiReceiptMode !== "off") {
          import("@/lib/ai-receipt").then(async ({ parseReceiptWithMode }) => {
            const mode = aiReceiptMode || "hybrid";
            setScanStatusText(getInitialStatusText(mode));
            setIsParsingReceipt(true);
            await new Promise((resolve) => setTimeout(resolve, 50));
            parseReceiptWithMode(initialReceiptFile, mode, aiApiKey, incomeCategories, expenseCategories, (msg) => {
              setScanStatusText(msg);
            })
              .then((parsed) => {
                reset({
                  type: parsed.type,
                  date: parsed.date,
                  name: parsed.name,
                  category: parsed.category,
                  subCategory: "",
                  amount: String(parsed.amount),
                  notes: parsed.notes ?? "",
                  source: "none",
                  destinationSource: "none",
                  vat: vatEnabledTypes?.[parsed.type] ? (parsed.type === "income" ? "yes" : "add") : "no",
                });
                toast.success("Receipt scanned!", { description: `Detected: ${parsed.name} (${currency}${parsed.amount})` });
              })
              .catch((err) => {
                console.error("Receipt parsing failed:", err);
                toast.error("Scan Unsuccessful", {
                  description: err instanceof Error && !err.message.includes("[object") ? err.message : "Could not read receipt details clearly. Please check lighting or enter details manually.",
                });
              })
              .finally(() => {
                setIsParsingReceipt(false);
              });
          });
        }
      } else if (!initialReceiptFile) {
        const lastUsedSource = (() => {
          try { return localStorage.getItem("pb-last-source") || "none"; } catch { return "none"; }
        })();
        reset({
          type: defaultType,
          date: new Date().toISOString().slice(0, 10),
          name: "",
          category: "",
          subCategory: "",
          amount: "",
          notes: "",
          source: lastUsedSource && (lastUsedSource === "none" || (sources || []).includes(lastUsedSource)) ? lastUsedSource : "none",
          destinationSource: "none",
          vat: false,
        });
      }
    }
  }, [open, editing, defaultType, reset, initialReceiptFile, processedFile, aiReceiptMode, aiApiKey, incomeCategories, expenseCategories, initialVoiceData]);

  const allTransactions = useBudget((s) => s.transactions);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  const categories: string[] = useMemo(
    () =>
      (
        watchType === "income" ? incomeCategories :
        watchType === "expense" ? expenseCategories :
        watchType === "transfer" ? transferCategories :
        watchType === "advance" ? advanceCategories :
        reimbursementCategories
      )
        .slice()
        .sort((a: string, b: string) => a.localeCompare(b)),
    [watchType, incomeCategories, expenseCategories, transferCategories, advanceCategories, reimbursementCategories]
  );

  // Top 6 frequent categories for 1-tap <3s logging
  const quickCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of allTransactions) {
      if (tx.type === watchType && tx.category) {
        counts.set(tx.category, (counts.get(tx.category) || 0) + 1);
      }
    }
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat)
      .filter((cat) => categories.includes(cat));
    const fallback = categories.filter((c) => !ranked.includes(c));
    return [...ranked, ...fallback].slice(0, 6);
  }, [allTransactions, watchType, categories]);

  const onInvalid = (errs: FieldErrors<FormData>) => {
    const missing: string[] = [];
    if (errs.category) missing.push("Category");
    if (errs.amount) missing.push("Amount");

    const desc = missing.length > 0
      ? `Please fill in: ${missing.join(", ")}`
      : "Please fill in all required fields before saving.";

    toast.error("Form Incomplete", { description: desc });
    haptic("error");
  };

  const onSubmit = (data: FormData) => {
    const amt = parseFloat(data.amount);
    if (!data.category || isNaN(amt) || amt <= 0) {
      onInvalid({
        category: !data.category ? { type: "required", message: "Category is required" } : undefined,
        amount: isNaN(amt) || amt <= 0 ? { type: "required", message: "Amount must be greater than 0" } : undefined,
      });
      return;
    }

    if (enableSplitTransactions && isSplitMode && splits.length > 0) {
      const invalidSplit = splits.some((s) => !s.category || isNaN(s.amount) || s.amount <= 0);
      if (invalidSplit) {
        toast.error("Invalid Splits", {
          description: "All split lines must specify a category and an amount greater than 0.",
        });
        return;
      }
    }

    const resolvedName = data.name?.trim() || translateCategory(data.category, appLanguage) || data.category;

    if (data.source && data.source !== "none") {
      try { localStorage.setItem("pb-last-source", data.source); } catch { /* ignore */ }
    }

    const payload = {
      type: data.type,
      date: data.date,
      name: resolvedName,
      category: data.category,
      subCategory: enableSubcategories && data.subCategory?.trim() ? data.subCategory.trim() : undefined,
      amount: amt,
      notes: data.notes,
      source: data.source === "none" ? undefined : data.source,
      destinationSource: data.type === "transfer" && data.destinationSource !== "none" ? data.destinationSource : undefined,
      vat: vatEnabledTypes?.[data.type] ? data.vat : false,
      splits: enableSplitTransactions && isSplitMode && splits.length > 0 ? splits : undefined,
    };
    if (editing) {
      budgetActions.updateTransaction(editing.id, payload);
      toast.success(`Updated ${formatMoney(amt, currency)} · ${resolvedName}`);
    } else {
      const createdId = budgetActions.addTransaction(payload);
      toast.success(`Logged ${formatMoney(amt, currency)} · ${resolvedName}`, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            budgetActions.deleteTransaction(createdId);
            toast("Transaction undone");
          },
        },
      });
    }
    haptic("success");
    onOpenChange(false);
  };

  const inputCls = "bg-muted/50 border border-transparent rounded-2xl sm:rounded-xl h-12 sm:h-10 px-4 sm:px-3 text-[15px] sm:text-sm font-semibold text-foreground shadow-none transition-all placeholder:text-muted-foreground/70 placeholder:font-medium focus:border-primary/40 focus:bg-background";
  const labelCls = "text-[11px] sm:text-[10px] uppercase font-bold text-muted-foreground/75 tracking-wider block mb-1.5 sm:mb-1";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !top-0 !bottom-0 !translate-y-0 !rounded-none w-full max-w-none h-[100dvh] max-h-[100dvh] sm:h-auto sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[24px] sm:w-[calc(100vw-2rem)] sm:max-w-[500px] sm:max-h-[90dvh] overflow-hidden flex flex-col p-0 border-0 shadow-2xl [&>button]:hidden">

        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        {/* ── Scrollable body ── */}
        <div className="flex-1 overflow-y-auto hide-scrollbar px-5 sm:px-6 pt-4 sm:pt-4 pb-6 sm:pb-3">
          <DialogHeader className="text-left mb-5 sm:mb-3">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-2xl sm:text-lg font-bold text-foreground tracking-tight">
                {editing ? t("dialogs.editTransaction", appLanguage) : t("dialogs.newTransaction", appLanguage)}
              </DialogTitle>
              {!editing && (
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isParsingReceipt}
                  aria-label="Scan Receipt"
                  title="Scan receipt with camera or image"
                  className="flex items-center justify-center h-11 w-11 sm:h-9 sm:w-9 rounded-full bg-primary/10 hover:bg-primary/20 text-primary transition-all active:scale-95 disabled:opacity-50 shrink-0"
                >
                  {isParsingReceipt ? (
                    <Loader2 className="h-5 w-5 sm:h-4 sm:w-4 animate-spin" />
                  ) : (
                    <Camera className="h-5 w-5 sm:h-4 sm:w-4" />
                  )}
                </button>
              )}
            </div>
          </DialogHeader>

          {/* Hidden camera/file input — supports camera, gallery images, and PDF receipts */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) parseFile(f); e.target.value = ""; }}
          />

          <form id="tx-form" onSubmit={handleSubmit(onSubmit, onInvalid)}>
            <div className="relative">
              {isParsingReceipt && (
                <div className="absolute inset-0 z-20 bg-background/50 backdrop-blur-[2px] flex flex-col items-center justify-center rounded-xl border border-primary/10">
                  <div className="animate-pulse flex flex-col items-center text-center px-4">
                    <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin mb-3"></div>
                    <p className="text-sm font-semibold text-primary">{scanStatusText}</p>
                  </div>
                </div>
              )}

              <div className={`space-y-4 sm:space-y-3.5 ${isParsingReceipt ? 'opacity-30 pointer-events-none' : ''}`}>
                {/* ── Quick-Add Hero: Type Pills + Auto-Focused Amount ── */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-2xl">
                    {(["expense", "income", "transfer"] as const).map((tp) => (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => {
                          setValue("type", tp);
                          setValue("category", "");
                          setValue("vat", false);
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                          watchType === tp
                            ? "bg-card text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t(`transactions.${tp}`, appLanguage) || tp}
                      </button>
                    ))}
                  </div>

                  {/* Hero Amount Input (auto-focused for <3s capture) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className={labelCls}>{t("dialogs.amount", appLanguage) || "Amount"}</Label>
                      {errors.amount && (
                        <span className="text-[10px] text-red-500 font-bold tracking-tight flex items-center gap-1">
                          <AlertCircle className="h-3 w-3" /> Required
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-muted-foreground pointer-events-none select-none">{currency}</span>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        autoFocus={!editing}
                        placeholder="0.00"
                        {...register("amount", {
                          required: "Amount is required",
                          validate: (v) => (!isNaN(parseFloat(v)) && parseFloat(v) > 0) || "Amount must be > 0"
                        })}
                        style={{ paddingLeft: `calc(1.75rem + ${currency.length}ch + 8px)` }}
                        className={`h-14 sm:h-12 text-2xl sm:text-xl font-extrabold rounded-2xl bg-muted/50 border border-transparent focus:border-primary/50 focus:bg-background [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                          errors.amount ? "border-red-500 ring-2 ring-red-500/20 bg-red-500/5" : ""
                        }`}
                      />
                    </div>
                  </div>

                  {/* 1-Tap Frequent Category Chips */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className={labelCls}>{t("dialogs.category", appLanguage) || "Category"}</Label>
                      {errors.category && (
                        <span className="text-[10px] text-red-500 font-bold tracking-tight flex items-center gap-1">
                          <AlertCircle className="h-3 w-3" /> Required
                        </span>
                      )}
                    </div>
                    {quickCategories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pb-1">
                        {quickCategories.map((cat) => {
                          const selected = watchCategory === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                setValue("category", cat, { shouldValidate: true });
                                setValue("vat", !!vatEnabledTypes?.[watchType] ? (watchType === "income" ? "yes" : "add") : "no");
                              }}
                              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                                selected
                                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                  : "border-border/70 bg-muted/40 text-foreground hover:bg-muted"
                              }`}
                            >
                              {translateCategory(cat, appLanguage)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <Controller
                      name="category"
                      control={control}
                      rules={{ required: "Category is required" }}
                      render={({ field }) => (
                        <SearchableCategorySelect
                          value={field.value}
                          onChange={(v) => {
                            field.onChange(v);
                            setValue("vat", !!vatEnabledTypes?.[watchType] ? (watchType === "income" ? "yes" : "add") : "no");
                          }}
                          categories={categories}
                          hasError={!!errors.category}
                        />
                      )}
                    />
                  </div>
                </div>

                {/* Optional Description (auto-defaults to Category if blank) */}
                <div className="space-y-1">
                  <Label className={labelCls}>Description (Optional)</Label>
                  <Input
                    {...register("name")}
                    placeholder={watchCategory ? `Defaults to "${translateCategory(watchCategory, appLanguage)}"` : "e.g. Coffee, Groceries (optional)"}
                    className={inputCls}
                  />
                </div>

                {/* Progressive Disclosure Toggle for Secondary Details */}
                {!editing && watchType !== "transfer" && (
                  <button
                    type="button"
                    onClick={() => setShowMoreDetails((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-muted/30 hover:bg-muted/50 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    <span>More details (Date, Type, Source, Notes)</span>
                    {showMoreDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}

                {(editing || showMoreDetails || watchType === "transfer" || watchType === "advance" || watchType === "reimbursement") && (
                <div className="space-y-4 sm:space-y-3.5">
                {/* Type (Full selector incl. Advance/Reimbursement) + Date */}
                <div className="grid grid-cols-2 gap-3 sm:gap-2.5">
                  <div className="space-y-1">
                    <Label className={labelCls}>{t("dialogs.transactionType", appLanguage) || "Type"}</Label>
                    <Controller
                      name="type"
                      control={control}
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={(v) => {
                          field.onChange(v);
                          setValue("category", "");
                          setValue("vat", false);
                        }}>
                          <SelectTrigger className={inputCls}><SelectValue /></SelectTrigger>
                          <SelectContent className="rounded-xl shadow-xl">
                            <SelectItem value="expense">{t("transactions.expense", appLanguage)}</SelectItem>
                            <SelectItem value="income">{t("transactions.income", appLanguage)}</SelectItem>
                            <SelectItem value="transfer">{t("transactions.transfer", appLanguage)}</SelectItem>
                            <SelectItem value="advance">{t("transactions.advance", appLanguage)}</SelectItem>
                            <SelectItem value="reimbursement">{t("transactions.reimbursement", appLanguage)}</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className={labelCls}>{t("dialogs.date", appLanguage) || "Date"}</Label>
                    <div
                      className="relative h-12 sm:h-10 cursor-pointer"
                      onClick={() => {
                        try {
                          const input = document.getElementById("tx-date-input") as HTMLInputElement;
                          if (input) {
                            if ("showPicker" in input && typeof input.showPicker === "function") {
                              input.showPicker();
                            } else {
                              input.focus();
                              input.click();
                            }
                          }
                        } catch {
                          // fallback
                        }
                      }}
                    >
                      <div className={`absolute inset-0 flex items-center justify-between ${inputCls} pointer-events-none`}>
                        <span className="font-semibold text-foreground text-[15px] sm:text-sm">{formatDateForDisplay(watchDate, dateDisplayFormat)}</span>
                        <CalendarIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-muted-foreground/70" />
                      </div>
                      <Input
                        id="tx-date-input"
                        type="date"
                        {...register("date")}
                        className="w-full h-12 sm:h-10 opacity-0 cursor-pointer absolute inset-0 z-10"
                      />
                    </div>
                  </div>
                </div>

                {/* Subcategory (Opt-in Phase 2) */}
                {enableSubcategories && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className={labelCls}>Subcategory (Optional)</Label>
                      {watchCategory && availableSubcategories.length > 0 && (
                        <span className="text-[10px] text-muted-foreground">{availableSubcategories.length} available</span>
                      )}
                    </div>
                    {availableSubcategories.length > 0 ? (
                      <Controller
                        name="subCategory"
                        control={control}
                        render={({ field }) => (
                          <Select
                            value={field.value || "none"}
                            onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                          >
                            <SelectTrigger className={inputCls}>
                              <SelectValue placeholder="Select subcategory (optional)" />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 rounded-xl shadow-xl">
                              <SelectItem value="none">No subcategory</SelectItem>
                              {availableSubcategories.map((sc: string) => (
                                <SelectItem key={sc} value={sc}>{sc}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    ) : (
                      <Input
                        {...register("subCategory")}
                        placeholder="e.g. Fuel, Maintenance, Snacks (optional)..."
                        className={inputCls}
                      />
                    )}
                  </div>
                )}

                {/* Source + Notes / Destination */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-2.5">
                  <div className="space-y-1">
                    <Label className={labelCls}>
                      {watchType === "transfer" ? "Paid From" : watchType === "advance" ? "Account" : "Source"}
                    </Label>
                    <Controller
                      name="source"
                      control={control}
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={(val) => handleSourceSelect("source", val, field.onChange)}>
                          <SelectTrigger className={inputCls}>
                            <SelectValue placeholder={t("dialogs.none", appLanguage)} />
                          </SelectTrigger>
                          <SelectContent className="max-h-72 rounded-xl shadow-xl">
                            <SelectItem value="none">{t("dialogs.none", appLanguage)}</SelectItem>
                            {(sources || []).map((s: string) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                            <SelectItem value="__add_new_source__" className="text-primary font-semibold border-t border-border/60 mt-1 pt-1 cursor-pointer focus:bg-primary/10 focus:text-primary">
                              <span className="flex items-center gap-1"><Plus className="h-3.5 w-3.5" />{t("dialogs.addSource", appLanguage)}</span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                  {watchType === "transfer" ? (
                    <div className="space-y-1">
                      <Label className={labelCls}>Paid Into</Label>
                      <Controller
                        name="destinationSource"
                        control={control}
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={(val) => handleSourceSelect("destinationSource", val, field.onChange)}>
                            <SelectTrigger className={inputCls}>
                              <SelectValue placeholder={t("dialogs.none", appLanguage)} />
                            </SelectTrigger>
                            <SelectContent className="max-h-72 rounded-xl shadow-xl">
                              <SelectItem value="none">{t("dialogs.none", appLanguage)}</SelectItem>
                              {(sources || []).map((s: string) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                              <SelectItem value="__add_new_source__" className="text-primary font-semibold border-t border-border/60 mt-1 pt-1 cursor-pointer focus:bg-primary/10 focus:text-primary">
                                <span className="flex items-center gap-1"><Plus className="h-3.5 w-3.5" />{t("dialogs.addSource", appLanguage)}</span>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className={labelCls}>Notes</Label>
                      <Input {...register("notes")} placeholder="Notes (optional)..." className={inputCls} />
                    </div>
                  )}
                </div>

                {/* Transfer notes row */}
                {watchType === "transfer" && (
                  <div className="space-y-1">
                    <Label className={labelCls}>Notes</Label>
                    <Input {...register("notes")} placeholder="Notes (optional)..." className={inputCls} />
                  </div>
                )}
                </div>
                )}

                {/* Split Transactions (Opt-in Phase 2) */}
                {enableSplitTransactions && (
                  <div className="rounded-2xl sm:rounded-xl bg-card border border-border/70 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-1.5">
                          <span>Split Transaction</span>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Opt-in</Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Divide this transaction across multiple categories.
                        </p>
                      </div>
                      <Switch
                        checked={isSplitMode}
                        onCheckedChange={(checked) => {
                          setIsSplitMode(checked);
                          if (checked && splits.length === 0) {
                            setSplits([
                              { category: watchCategory || categories[0] || "General", amount: currentNumAmount || 0, notes: "" },
                            ]);
                          }
                        }}
                      />
                    </div>

                    {isSplitMode && (
                      <div className="pt-2 border-t border-border/50 space-y-2.5">
                        <div className="space-y-2">
                          {splits.map((split, idx) => (
                            <div key={idx} className="p-2.5 rounded-xl border border-border/50 bg-muted/20 space-y-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-muted-foreground w-4">#{idx + 1}</span>
                                <div className="flex-1">
                                  <Select
                                    value={split.category}
                                    onValueChange={(val) => updateSplitItem(idx, { category: val })}
                                  >
                                    <SelectTrigger className="h-8 text-xs bg-background">
                                      <SelectValue placeholder="Select Category" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-60 rounded-xl">
                                      {categories.map((cat) => (
                                        <SelectItem key={cat} value={cat}>{translateCategory(cat, appLanguage)}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="w-28 relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">{currency}</span>
                                  <Input
                                    type="number"
                                    inputMode="decimal"
                                    step="any"
                                    value={split.amount || ""}
                                    onChange={(e) => updateSplitItem(idx, { amount: parseFloat(e.target.value) || 0 })}
                                    placeholder="0.00"
                                    className="h-8 pl-6 pr-2 text-xs font-mono font-semibold bg-background text-right"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeSplitItem(idx)}
                                  className="p-1 rounded-md text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                                  aria-label="Remove split"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <Input
                                value={split.notes || ""}
                                onChange={(e) => updateSplitItem(idx, { notes: e.target.value })}
                                placeholder="Split notes / line-item detail (optional)..."
                                className="h-7 text-[11px] bg-background"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={addSplitItem}
                            className="h-7 px-2.5 text-xs rounded-lg gap-1"
                          >
                            <Plus className="h-3 w-3" /> Add Split Line
                          </Button>

                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-muted-foreground">
                              Splits Total: <strong className="font-mono text-foreground">{formatMoney(totalSplitsAmount, currency)}</strong>
                            </span>
                            {Math.abs(totalSplitsAmount - currentNumAmount) > 0.01 && (
                              <button
                                type="button"
                                onClick={syncAmountFromSplits}
                                className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                              >
                                Sync with total
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* VAT toggle — only when type has VAT enabled */}
                {typeHasVat && (
                  <div className="rounded-2xl sm:rounded-xl bg-muted/40 p-4 sm:p-3 border border-border/40 space-y-3 sm:space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="h-7 w-7 sm:h-6 sm:w-6 rounded-full bg-primary/15 flex items-center justify-center text-primary shrink-0">
                          <Receipt className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={2.5} />
                        </div>
                        <span className="text-sm sm:text-xs font-bold text-foreground">
                          {t("vat.vatMode", appLanguage)} ({(vatRate * 100).toFixed(1)}%)
                        </span>
                      </div>
                      <Controller
                        name="vat"
                        control={control}
                        render={({ field }) => {
                          const val = field.value === true ? "add" : field.value === false ? "no" : (field.value || "no");
                          const isIncome = watchType === "income";

                          const options = isIncome
                            ? [
                                { id: "no", label: t("vat.noVat", appLanguage) || "No VAT" },
                                { id: "yes", label: "+ VAT" },
                                { id: "add", label: "Inc. VAT" },
                              ]
                            : [
                                { id: "no", label: t("vat.noVat", appLanguage) || "No VAT" },
                                { id: "add", label: "Inc. VAT" },
                                { id: "reverse", label: "Self-Tax" },
                                { id: "yes", label: "+ VAT" },
                              ];

                          return (
                            <div className="flex items-center gap-1 bg-background/80 p-0.5 rounded-lg border border-border/60">
                              {options.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => field.onChange(opt.id)}
                                  className={`px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                                    val === opt.id
                                      ? opt.id === "no"
                                        ? "bg-muted text-foreground font-bold shadow-xs border border-border/50"
                                        : opt.id === "reverse"
                                        ? "bg-amber-600 text-white font-bold shadow-xs"
                                        : opt.id === "add"
                                        ? "bg-emerald-600 text-white font-bold shadow-xs"
                                        : "bg-primary text-primary-foreground font-bold shadow-xs"
                                      : "text-muted-foreground hover:text-foreground"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          );
                        }}
                      />
                    </div>

                    {/* Live VAT Calculation Breakdown Preview */}
                    <div className="pt-1.5 border-t border-border/30 grid grid-cols-3 gap-1.5 text-center">
                      <div className="bg-background/60 p-1.5 rounded-lg border border-border/30 space-y-0.5">
                        <div className="text-[8.5px] sm:text-[9.5px] uppercase font-bold text-muted-foreground tracking-wider">{t("vat.taxableAmount", appLanguage) || "Net Base"}</div>
                        <div className="font-mono text-[11px] sm:text-xs font-semibold text-foreground">
                          {formatMoney(liveVatInfo.baseAmount, currency)}
                        </div>
                      </div>
                      <div className="bg-background/60 p-1.5 rounded-lg border border-border/30 space-y-0.5">
                        <div className="text-[8.5px] sm:text-[9.5px] uppercase font-bold text-muted-foreground tracking-wider">
                          {liveVatInfo.vatMode === "reverse" ? "Self-Tax" : t("vat.vatLabel", appLanguage) || "VAT"} ({(vatRate * 100).toFixed(1)}%)
                        </div>
                        <div className={`font-mono text-[11px] sm:text-xs font-bold ${
                          liveVatInfo.hasVat 
                            ? liveVatInfo.vatMode === "reverse" 
                              ? "text-amber-600 dark:text-amber-400" 
                              : "text-primary" 
                            : "text-muted-foreground"
                        }`}>
                          {liveVatInfo.vatMode === "yes" ? "+" : ""}
                          {formatMoney(liveVatInfo.vatAmount, currency)}
                        </div>
                      </div>
                      <div className="bg-background/60 p-1.5 rounded-lg border border-border/30 space-y-0.5">
                        <div className="text-[8.5px] sm:text-[9.5px] uppercase font-bold text-muted-foreground tracking-wider">
                          {watchType === "income" 
                            ? (t("vat.incomeTotal", appLanguage) || "Total Billed") 
                            : liveVatInfo.vatMode === "reverse" 
                            ? "Paid to Vendor"
                            : (t("vat.totalVatPaid", appLanguage) || "Total Cost")}
                        </div>
                        <div className="font-mono text-[11px] sm:text-xs font-bold text-foreground">
                          {formatMoney(liveVatInfo.totalAmount, currency)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </form>
        </div>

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
            type="submit"
            form="tx-form"
            size="sm"
            className="flex-1 sm:flex-none sm:ml-auto rounded-2xl sm:rounded-xl h-12 sm:h-10 font-bold px-6 transition-all bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 text-sm"
            disabled={isParsingReceipt}
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>{editing ? t("actions.saveChanges", appLanguage) : t("dashboard.addTransaction", appLanguage)}</span>
          </Button>
        </div>
      </DialogContent>

      {/* ── Add Source mini dialog ── */}
      <Dialog open={addSourceOpen} onOpenChange={setAddSourceOpen}>
        <DialogContent className="max-w-sm rounded-2xl p-5 space-y-4 z-[70]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">{t("dialogs.addSource", appLanguage)}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={newSourceName}
            onChange={(e) => setNewSourceName(e.target.value)}
            placeholder="e.g. GTBank, Cash, Opay..."
            className="h-11 rounded-xl"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const name = newSourceName.trim();
                if (name) {
                  budgetActions.addSource(name);
                  setValue(targetSourceField, name);
                  setAddSourceOpen(false);
                }
              }
            }}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" className="rounded-xl" onClick={() => setAddSourceOpen(false)}>
              {t("actions.cancel", appLanguage)}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-xl"
              disabled={!newSourceName.trim()}
              onClick={() => {
                const name = newSourceName.trim();
                if (!name) return;
                budgetActions.addSource(name);
                setValue(targetSourceField, name);
                setAddSourceOpen(false);
              }}
            >
              {t("actions.add", appLanguage) || "Add"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}