/**
 * Desktop Keyboard-First Quick-Entry Ledger Sheet + Excel/CSV Clipboard Paste
 * Ported from Payroll Pro's QuickAddForm.tsx for rapid batch transaction entry.
 */
import { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus, Trash2, ClipboardPaste, CheckCircle2, Table2 } from "lucide-react";
import { budgetActions, useBudget, type TxType } from "@/lib/budget-store";
import { toast } from "sonner";

interface GridRow {
  date: string;
  type: TxType;
  name: string;
  category: string;
  amount: string;
  source: string;
}

const makeEmptyRow = (defaultCategory: string): GridRow => ({
  date: new Date().toISOString().slice(0, 10),
  type: "expense",
  name: "",
  category: defaultCategory,
  amount: "",
  source: "",
});

export function QuickLedgerSheetModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const expenseCategories = useBudget((s) => s.expenseCategories);
  const incomeCategories = useBudget((s) => s.incomeCategories);
  const currency = useBudget((s) => s.currency);
  const defaultCat = expenseCategories[0] || "General";

  const [rows, setRows] = useState<GridRow[]>(() =>
    Array.from({ length: 4 }, () => makeEmptyRow(defaultCat))
  );
  const [pasteText, setPasteText] = useState("");
  const lastRowRef = useRef<HTMLInputElement | null>(null);

  const updateRow = (idx: number, patch: Partial<GridRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setRows((prev) => [...prev, makeEmptyRow(defaultCat)]);
    setTimeout(() => lastRowRef.current?.focus(), 20);
  };

  const parseAmount = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.-]/g, "");
    const n = parseFloat(cleaned);
    return isNaN(n) ? 0 : Math.abs(n);
  };

  const handleSaveGrid = () => {
    const valid = rows.filter((r) => parseAmount(r.amount) > 0 && (r.category || r.name));
    if (valid.length === 0) {
      toast.error("Enter at least one row with a valid amount.");
      return;
    }

    const createdIds: string[] = [];
    for (const r of valid) {
      const cat = r.category.trim() || defaultCat;
      const id = budgetActions.addTransaction({
        date: r.date || new Date().toISOString().slice(0, 10),
        type: r.type,
        name: r.name.trim() || cat,
        category: cat,
        amount: parseAmount(r.amount),
        source: r.source.trim() || undefined,
      });
      createdIds.push(id);
    }

    toast.success(`Saved ${createdIds.length} transaction${createdIds.length === 1 ? "" : "s"}`, {
      duration: 5000,
      action: {
        label: "Undo All",
        onClick: () => {
          budgetActions.bulkDeleteTransactions(createdIds);
          toast("Batch entry undone");
        },
      },
    });
    setRows(Array.from({ length: 4 }, () => makeEmptyRow(defaultCat)));
    onOpenChange(false);
  };

  const handleParsePaste = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error("Paste at least one row from Excel or CSV.");
      return;
    }

    const parsed: GridRow[] = [];
    for (const line of lines) {
      const cols = line.includes("\t") ? line.split("\t") : line.split(",");
      if (cols.length < 2) continue;
      // Support flexible formats: [Date, Description, Category, Amount, Type?] OR [Description, Amount, Category?]
      const looksLikeDate = /^\d{4}-\d{2}-\d{2}$/.test(cols[0].trim());
      if (looksLikeDate) {
        const amt = parseAmount(cols[3] || cols[2] || "0");
        if (amt <= 0) continue;
        const rawType = (cols[4] || "").toLowerCase().trim();
        parsed.push({
          date: cols[0].trim(),
          name: (cols[1] || "").trim(),
          category: (cols[2] || defaultCat).trim(),
          amount: String(amt),
          type: rawType === "income" ? "income" : "expense",
          source: (cols[5] || "").trim(),
        });
      } else {
        const amt = parseAmount(cols[1] || cols[2] || "0");
        if (amt <= 0) continue;
        parsed.push({
          date: new Date().toISOString().slice(0, 10),
          name: cols[0].trim(),
          category: (cols[2] || defaultCat).trim(),
          amount: String(amt),
          type: "expense",
          source: "",
        });
      }
    }

    if (parsed.length === 0) {
      toast.error("Could not parse rows. Format: Date, Description, Category, Amount");
      return;
    }
    setRows(parsed);
    setPasteText("");
    toast.success(`Loaded ${parsed.length} rows into the Quick Sheet — review and click Save All.`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[88dvh] flex flex-col rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Table2 className="h-5 w-5 text-primary" />
            Quick-Entry Ledger Sheet
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="grid" className="flex-1 flex flex-col min-h-0">
          <TabsList className="w-fit mb-3">
            <TabsTrigger value="grid">Keyboard Grid ({rows.length})</TabsTrigger>
            <TabsTrigger value="paste" className="gap-1.5">
              <ClipboardPaste className="h-3.5 w-3.5" /> Paste Excel / CSV
            </TabsTrigger>
          </TabsList>

          <TabsContent value="grid" className="flex-1 overflow-y-auto space-y-2 mt-0">
            <div className="grid grid-cols-12 gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">
              <span className="col-span-2">Date</span>
              <span className="col-span-2">Type</span>
              <span className="col-span-3">Description</span>
              <span className="col-span-2">Category</span>
              <span className="col-span-2">Amount ({currency})</span>
              <span className="col-span-1 text-right">Del</span>
            </div>

            {rows.map((row, idx) => {
              const cats = row.type === "income" ? incomeCategories : expenseCategories;
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Input
                    type="date"
                    value={row.date}
                    onChange={(e) => updateRow(idx, { date: e.target.value })}
                    className="col-span-2 h-9 text-xs rounded-lg"
                  />
                  <select
                    value={row.type}
                    onChange={(e) => updateRow(idx, { type: e.target.value as TxType })}
                    className="col-span-2 h-9 text-xs rounded-lg border border-input bg-background px-2 font-medium"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <Input
                    ref={idx === rows.length - 1 ? lastRowRef : undefined}
                    value={row.name}
                    onChange={(e) => updateRow(idx, { name: e.target.value })}
                    placeholder="Optional description"
                    className="col-span-3 h-9 text-xs rounded-lg"
                  />
                  <select
                    value={row.category}
                    onChange={(e) => updateRow(idx, { category: e.target.value })}
                    className="col-span-2 h-9 text-xs rounded-lg border border-input bg-background px-2 font-medium truncate"
                  >
                    {cats.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    inputMode="decimal"
                    value={row.amount}
                    onChange={(e) => updateRow(idx, { amount: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (idx === rows.length - 1) addRow();
                      }
                    }}
                    placeholder="0.00"
                    className="col-span-2 h-9 text-xs font-bold rounded-lg"
                  />
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between pt-3">
              <Button type="button" variant="outline" size="sm" onClick={addRow} className="rounded-xl gap-1.5">
                <Plus className="h-3.5 w-3.5" /> Add Row (Enter)
              </Button>
              <Button type="button" onClick={handleSaveGrid} className="rounded-xl gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Save All Valid Rows
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="paste" className="space-y-3 mt-0">
            <p className="text-xs text-muted-foreground">
              Paste tab-separated rows from Excel or comma-separated CSV. Supports{" "}
              <code>YYYY-MM-DD, Description, Category, Amount, Type</code> or <code>Description, Amount, Category</code>.
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={8}
              placeholder={"2026-12-15\tCoffee\tDining & Coffee\t2500\texpense\n2026-12-15\tFuel\tTransport\t18000\texpense"}
              className="w-full rounded-xl border border-input bg-muted/30 p-3 text-xs font-mono focus:outline-none focus:border-primary"
            />
            <Button type="button" onClick={handleParsePaste} className="rounded-xl gap-1.5">
              <ClipboardPaste className="h-4 w-4" /> Parse into Grid
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
