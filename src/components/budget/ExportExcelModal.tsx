/**
 * Export to Excel Scope Modal (ported from Payroll Pro's ExportScopeModal.tsx)
 * Export-only modal — generates a fully styled, live-formula .xlsx workbook
 * that operates like Pacific Budget inside Microsoft Excel.
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { FileSpreadsheet, Download, Loader2 } from "lucide-react";
import { getBudgetState, useBudget } from "@/lib/budget-store";
import { useWorkspaces } from "@/lib/workspace-store";
import { MONTHS } from "@/lib/budget-defaults";
import type { ExcelExportScope, ExcelInfoScope } from "@/lib/excel-engine";
import { toast } from "sonner";

const INFO_SCOPES: { id: ExcelInfoScope; label: string; desc: string }[] = [
  {
    id: "all",
    label: "Complete Financial Package (All Interactive Sheets)",
    desc: "Executive Summary, Live Parameters, Master Ledger (+50 blank formula rows), 12-Month Matrix, Categories, Budgets & Bills, and Financial Goals.",
  },
  {
    id: "ledger-summary",
    label: "Executive Summary, Master Ledger & 12-Month Matrix",
    desc: "Core interactive ledger with live cross-sheet SUMIF/SUMIFS dashboard and category breakdown.",
  },
  {
    id: "budgets-bills",
    label: "Budgets & Recurring Bills Schedule",
    desc: "Planned bills & spending caps linked to live actuals and variance status formulas.",
  },
  {
    id: "goals-savings",
    label: "Financial Goals & Savings Guardrails",
    desc: "Savings pots, progress percentages, deadlines, and guardrail enforcement modes.",
  },
  {
    id: "vat-report",
    label: "VAT Reconciliation Workbook",
    desc: "Master Ledger with live Exclusive/Inclusive/Reverse VAT formulas linked to Parameters.",
  },
];

export function ExportExcelModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const now = new Date();
  const sources = useBudget((s) => s.sources);
  const transactions = useBudget((s) => s.transactions);
  const activeWorkspace = useWorkspaces((s) =>
    s.workspaces.find((w) => w.id === s.activeId)
  );

  const [scope, setScope] = useState<ExcelExportScope>(() => {
    const ymPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const hasCurrentMonth = transactions.some((tx) => tx.date?.startsWith(ymPrefix));
    return hasCurrentMonth || transactions.length === 0 ? "current-month" : "full-year";
  });
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [informationScope, setInformationScope] = useState<ExcelInfoScope>("all");
  const [includeFormulas, setIncludeFormulas] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const years = Array.from({ length: 7 }, (_, i) => now.getFullYear() - 4 + i);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { exportPacificBudgetWorkbook } = await import("@/lib/excel-engine");
      const filename = await exportPacificBudgetWorkbook(getBudgetState(), {
        scope,
        selectedYear,
        selectedMonth,
        sourceFilter,
        informationScope,
        includeFormulas,
        workspaceName: activeWorkspace?.name || "Pacific Budget",
      });
      toast.success(`Exported ${filename}`, {
        description: includeFormulas
          ? "Open in Microsoft Excel — edit Parameters or add rows in Master Ledger to see live recalculations."
          : "Static formatted workbook downloaded.",
      });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export Excel workbook");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl p-5 space-y-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <div className="text-base font-bold leading-tight">Export to Excel</div>
              <div className="text-[11px] font-normal text-muted-foreground">
                Generate a corporate, formula-driven .xlsx workbook that operates like the app
              </div>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {/* Scope Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Time Scope
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "current-month", label: "Single Month" },
                  { id: "full-year", label: "Full Year (12 Mo.)" },
                  { id: "all-history", label: "All History" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    scope === opt.id
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border/70 bg-muted/30 text-foreground hover:bg-muted/60"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Period & Account Selectors */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Month</label>
              <select
                value={selectedMonth}
                disabled={scope !== "current-month"}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs font-medium disabled:opacity-45"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Year</label>
              <select
                value={selectedYear}
                disabled={scope === "all-history"}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs font-medium disabled:opacity-45"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Account</label>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs font-medium"
              >
                <option value="ALL">All Sources</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Information Scope */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Information Scope
            </label>
            <select
              value={informationScope}
              onChange={(e) => setInformationScope(e.target.value as ExcelInfoScope)}
              className="w-full h-10 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
            >
              {INFO_SCOPES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground leading-relaxed px-1">
              {INFO_SCOPES.find((s) => s.id === informationScope)?.desc}
            </p>
          </div>

          {/* Live Formulas Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-foreground">
                Live Interactive Excel Formulas (App-in-Excel Mode)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Includes live <code>=SUMIF</code>/<code>=SUMIFS</code>, editable Parameters sheet, and 50 pre-wired blank ledger rows.
              </p>
            </div>
            <Switch checked={includeFormulas} onCheckedChange={setIncludeFormulas} />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="rounded-xl">
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={isExporting}
            onClick={handleExport}
            className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {isExporting ? "Generating..." : "Export .xlsx Workbook"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
