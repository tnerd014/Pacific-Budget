/**
 * Pacific Budget — Executive Formula-Driven Excel Engine (ported from Payroll Pro's excelEngine.ts)
 * Exports a professionally styled, multi-sheet .xlsx workbook that operates like the live app
 * inside Microsoft Excel: edit transactions, budgets, or VAT rate in Excel and watch
 * Executive Summary, 12-Month Matrix, Categories, Budgets, Goals, and VAT recalculate live.
 */
import XLSX from "xlsx-js-style";
import type { BudgetState, Transaction } from "./budget-store";
import { getVatDetails } from "./budget-store";
import { MONTHS } from "./budget-defaults";
import { enhanceDashboardWorkbook } from "./excel-charts";

export type ExcelExportScope = "current-month" | "full-year" | "all-history";

export type ExcelInfoScope =
  | "all"
  | "ledger-summary"
  | "budgets-bills"
  | "goals-savings"
  | "vat-report";

export interface ExcelExportOptions {
  scope: ExcelExportScope;
  selectedYear: number;
  selectedMonth: number; // 0-11
  sourceFilter: string; // "ALL" or specific source
  informationScope: ExcelInfoScope;
  includeFormulas: boolean;
  workspaceName: string;
}

const CURRENCY_FMT = '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)';
const PCT_FMT = "0.0%";
const FONT_FAMILY = "Calibri";

const C_TITLE_DARK = "0F172A";
const C_HEADER_NAVY = "1E293B";
const C_HEADER_BLUE = "1E3A8A";
const C_HEADER_SLATE = "334155";
const C_HEADER_EMERALD = "065F46";
const C_WHITE = "FFFFFF";
const C_ZEBRA = "F8FAFC";
const C_TOTAL_BG = "F1F5F9";
const C_SECTION_BG = "E2E8F0";
const C_BORDER_LIGHT = "CBD5E1";
const C_BORDER_MED = "64748B";

const BORDER_DATA = {
  top: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
  bottom: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
  left: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
  right: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
};

const BORDER_HEADER = {
  top: { style: "medium", color: { rgb: C_TITLE_DARK } },
  bottom: { style: "medium", color: { rgb: C_TITLE_DARK } },
  left: { style: "thin", color: { rgb: "334155" } },
  right: { style: "thin", color: { rgb: "334155" } },
};

const BORDER_TOTAL = {
  top: { style: "thin", color: { rgb: C_BORDER_MED } },
  bottom: { style: "double", color: { rgb: C_TITLE_DARK } },
  left: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
  right: { style: "thin", color: { rgb: C_BORDER_LIGHT } },
};

function styleWorksheetCorporate(ws: XLSX.WorkSheet, headerRowIdx = 4, currencyCols: number[] = [], pctCols: number[] = []) {
  if (!ws || !ws["!ref"]) return ws;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const maxRow = range.e.r;
  const maxCol = range.e.c;

  // Merge corporate letterhead rows 0..2
  if (maxCol > 0) {
    ws["!merges"] = ws["!merges"] || [];
    ws["!merges"].push(
      { s: { r: 0, c: 0 }, e: { r: 0, c: maxCol } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: maxCol } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: maxCol } }
    );
  }

  const rowHeights: { hpt: number }[] = [];
  const totalRows = new Set<number>();
  const sectionRows = new Set<number>();

  for (let r = headerRowIdx + 1; r <= maxRow; r++) {
    const c0 = String(ws[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "").toUpperCase();
    const c1 = String(ws[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").toUpperCase();
    if (c0.startsWith("TOTAL") || c1.startsWith("TOTAL") || c0.includes("NET CASHFLOW")) {
      totalRows.add(r);
    } else if (c0.length > 5 && c0 === String(ws[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "") && !c1) {
      sectionRows.add(r);
      if (maxCol > 0) {
        ws["!merges"]!.push({ s: { r, c: 0 }, e: { r, c: maxCol } });
      }
    }
  }

  for (let r = 0; r <= maxRow; r++) {
    if (r === 0) rowHeights[r] = { hpt: 26 };
    else if (r === 1) rowHeights[r] = { hpt: 20 };
    else if (r === 2) rowHeights[r] = { hpt: 17 };
    else if (r === 3) rowHeights[r] = { hpt: 10 };
    else if (r === headerRowIdx) rowHeights[r] = { hpt: 28 };
    else if (sectionRows.has(r)) rowHeights[r] = { hpt: 22 };
    else if (totalRows.has(r)) rowHeights[r] = { hpt: 24 };
    else rowHeights[r] = { hpt: 20 };

    for (let c = 0; c <= maxCol; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      let cell = ws[ref];
      if (!cell) {
        if (r >= headerRowIdx) {
          cell = { t: "s", v: "" };
          ws[ref] = cell;
        } else {
          continue;
        }
      }

      if (r === 0) {
        cell.s = {
          font: { name: FONT_FAMILY, sz: 14, bold: true, color: { rgb: C_TITLE_DARK } },
          fill: { fgColor: { rgb: C_ZEBRA } },
          alignment: { vertical: "center", horizontal: "left" },
        };
      } else if (r === 1) {
        cell.s = {
          font: { name: FONT_FAMILY, sz: 11, bold: true, color: { rgb: C_HEADER_NAVY } },
          fill: { fgColor: { rgb: C_ZEBRA } },
          alignment: { vertical: "center", horizontal: "left" },
        };
      } else if (r === 2) {
        cell.s = {
          font: { name: FONT_FAMILY, sz: 9, color: { rgb: "64748B" } },
          fill: { fgColor: { rgb: C_ZEBRA } },
          alignment: { vertical: "center", horizontal: "left" },
        };
      } else if (r === headerRowIdx) {
        const hText = String(cell.v || "").toLowerCase();
        let bg = C_HEADER_NAVY;
        if (hText.includes("net") || hText.includes("saved") || hText.includes("savings")) bg = C_HEADER_EMERALD;
        else if (hText.includes("income") || hText.includes("budget") || hText.includes("target")) bg = C_HEADER_BLUE;
        else if (hText.includes("expense") || hText.includes("vat")) bg = C_HEADER_SLATE;

        cell.s = {
          font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: C_WHITE } },
          fill: { fgColor: { rgb: bg } },
          border: BORDER_HEADER,
          alignment: {
            vertical: "center",
            horizontal: currencyCols.includes(c) || pctCols.includes(c) ? "right" : "left",
            wrapText: true,
          },
        };
      } else if (sectionRows.has(r)) {
        cell.s = {
          font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: C_TITLE_DARK } },
          fill: { fgColor: { rgb: C_SECTION_BG } },
          border: BORDER_DATA,
          alignment: { vertical: "center", horizontal: "left" },
        };
      } else if (totalRows.has(r)) {
        const isNum = currencyCols.includes(c) || pctCols.includes(c);
        cell.s = {
          font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: C_TITLE_DARK } },
          fill: { fgColor: { rgb: C_TOTAL_BG } },
          border: BORDER_TOTAL,
          numFmt: pctCols.includes(c) ? PCT_FMT : currencyCols.includes(c) ? CURRENCY_FMT : undefined,
          alignment: { vertical: "center", horizontal: isNum ? "right" : "left" },
        };
      } else if (r > headerRowIdx) {
        const isZebra = (r - headerRowIdx) % 2 === 0;
        const isNum = currencyCols.includes(c) || pctCols.includes(c);
        cell.s = {
          font: { name: FONT_FAMILY, sz: 10, color: { rgb: C_TITLE_DARK } },
          fill: { fgColor: { rgb: isZebra ? C_ZEBRA : C_WHITE } },
          border: BORDER_DATA,
          numFmt: pctCols.includes(c) ? PCT_FMT : currencyCols.includes(c) ? CURRENCY_FMT : undefined,
          alignment: { vertical: "center", horizontal: isNum ? "right" : c === 0 ? "center" : "left" },
        };
      }
    }
  }

  ws["!rows"] = rowHeights;
  return ws;
}

function filterTransactions(state: BudgetState, opts: ExcelExportOptions): Transaction[] {
  const ymPrefix = `${opts.selectedYear}-${String(opts.selectedMonth + 1).padStart(2, "0")}`;
  const yPrefix = `${opts.selectedYear}`;
  return state.transactions.filter((tx) => {
    if (opts.sourceFilter !== "ALL" && (tx.source || "") !== opts.sourceFilter) return false;
    if (opts.scope === "current-month" && !tx.date?.startsWith(ymPrefix)) return false;
    if (opts.scope === "full-year" && !tx.date?.startsWith(yPrefix)) return false;
    return true;
  });
}

function buildDashboardSheet(opts: {
  workspaceName: string;
  periodLabel: string;
  sourceFilter: string;
  includeFormulas: boolean;
  ledgerDataStart: number;
  ledgerDataEnd: number;
  ledgerTotalRow: number;
  budgetMultiplier: number;
  monthlyExpenseBudget: number;
  staticIncome: number;
  staticExpense: number;
  staticTotalVat: number;
  incomeCount: number;
  expenseCount: number;
  topCategories: Array<{ name: string; entries: number; amount: number; share: number }>;
  goals: Array<{ name: string; current: number; target: number }>;
  hasMatrix: boolean;
  hasCategories: boolean;
  hasGoals: boolean;
}): XLSX.WorkSheet {
  const {
    workspaceName,
    periodLabel,
    sourceFilter,
    includeFormulas: f,
    ledgerDataStart,
    ledgerDataEnd,
    ledgerTotalRow,
    budgetMultiplier,
    monthlyExpenseBudget,
    staticIncome,
    staticExpense,
    staticTotalVat,
    incomeCount,
    expenseCount,
    topCategories,
    goals,
    hasMatrix,
    hasCategories,
    hasGoals,
  } = opts;

  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];

  const setCell = (
    r: number,
    c: number,
    val: string | number | { t: "n" | "s"; f: string; v?: string | number },
    style: Record<string, any>
  ) => {
    const ref = XLSX.utils.encode_cell({ r, c });
    if (typeof val === "object" && val !== null && "f" in val) {
      ws[ref] = val.v !== undefined ? { t: val.t, f: val.f, v: val.v, s: style } : { t: val.t, f: val.f, s: style };
    } else if (typeof val === "number") {
      ws[ref] = { t: "n", v: val, s: style };
    } else {
      ws[ref] = { t: "s", v: val, s: style };
    }
  };

  const fillRange = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    style: Record<string, any>
  ) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!ws[ref]) {
          ws[ref] = { t: "s", v: "", s: style };
        } else {
          ws[ref].s = { ...style, ...(ws[ref].s || {}) };
        }
      }
    }
  };

  // Paint soft slate canvas across rows 0..55, cols 0..15 (A..P)
  const canvasStyle = { fill: { fgColor: { rgb: "F1F5F9" } } };
  fillRange(0, 0, 55, 15, canvasStyle);

  // ── ROW 1-2 (r=1..2, B2:O3): HERO COMMAND BANNER ───────────────────────
  const bannerStyleTop = {
    font: { name: FONT_FAMILY, sz: 16, bold: true, color: { rgb: C_WHITE } },
    fill: { fgColor: { rgb: C_TITLE_DARK } },
    alignment: { vertical: "center", horizontal: "left" },
  };
  const bannerStyleSub = {
    font: { name: FONT_FAMILY, sz: 10, color: { rgb: "CBD5E1" } },
    fill: { fgColor: { rgb: C_TITLE_DARK } },
    alignment: { vertical: "center", horizontal: "left" },
  };
  merges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: 14 } });
  merges.push({ s: { r: 2, c: 1 }, e: { r: 2, c: 14 } });
  fillRange(1, 1, 1, 14, bannerStyleTop);
  fillRange(2, 1, 2, 14, bannerStyleSub);
  setCell(1, 1, `  ${workspaceName.toUpperCase()} — FINANCIAL COMMAND DASHBOARD`, bannerStyleTop);
  setCell(
    2,
    1,
    `  Period: ${periodLabel}   •   Account: ${sourceFilter}   •   Mode: ${f ? "Live Interactive Formulas (Edit Master Ledger or Parameters)" : "Static Snapshot"}`,
    bannerStyleSub
  );

  // ── ROW 4-6 (r=4..6): 5 COLOR-CODED KPI HERO CARDS ──────────────────────
  const budgetAllowance = monthlyExpenseBudget * budgetMultiplier;
  const staticNet = staticIncome - staticExpense;
  const staticBudgetLeft = budgetAllowance - staticExpense;
  const staticSavingsRate = staticIncome > 0 ? staticNet / staticIncome : 0;

  const kpiCards = [
    {
      c1: 1,
      c2: 2,
      title: "TOTAL INCOME",
      accent: "059669",
      bg: "ECFDF5",
      border: "A7F3D0",
      text: "065F46",
      numFmt: CURRENCY_FMT,
      value: f
        ? {
            t: "n" as const,
            v: staticIncome,
            f: `SUMIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"income",'Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd})+SUMIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"reimbursement",'Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd})`,
          }
        : staticIncome,
      sub: f
        ? {
            t: "s" as const,
            v: `${incomeCount} inflows recorded`,
            f: `COUNTIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"income")+COUNTIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"reimbursement")&" inflows recorded"`,
          }
        : `${incomeCount} inflows recorded`,
    },
    {
      c1: 4,
      c2: 5,
      title: "TOTAL EXPENSES",
      accent: "E11D48",
      bg: "FFF1F2",
      border: "FECDD3",
      text: "9F1239",
      numFmt: CURRENCY_FMT,
      value: f
        ? {
            t: "n" as const,
            v: staticExpense,
            f: `SUMIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"expense",'Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd})+SUMIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"advance",'Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd})`,
          }
        : staticExpense,
      sub: f
        ? {
            t: "s" as const,
            v: `${expenseCount} outflows recorded`,
            f: `COUNTIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"expense")+COUNTIF('Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"advance")&" outflows recorded"`,
          }
        : `${expenseCount} outflows recorded`,
    },
    {
      c1: 7,
      c2: 8,
      title: "NET CASHFLOW",
      accent: "2563EB",
      bg: "EFF6FF",
      border: "BFDBFE",
      text: "1E40AF",
      numFmt: CURRENCY_FMT,
      value: f ? { t: "n" as const, v: staticNet, f: "B6-E6" } : staticNet,
      sub: f
        ? {
            t: "s" as const,
            v: staticNet >= 0 ? "Positive Surplus" : "Deficit Alert",
            f: 'IF(H6>=0,"Positive Surplus","Deficit Alert")',
          }
        : staticNet >= 0
          ? "Positive Surplus"
          : "Deficit Alert",
    },
    {
      c1: 10,
      c2: 11,
      title: "BUDGET REMAINING",
      accent: "D97706",
      bg: "FFFBEB",
      border: "FDE68A",
      text: "92400E",
      numFmt: CURRENCY_FMT,
      value: f
        ? { t: "n" as const, v: staticBudgetLeft, f: `('Parameters'!$B$8*${budgetMultiplier})-E6` }
        : staticBudgetLeft,
      sub: f
        ? {
            t: "s" as const,
            v: staticBudgetLeft >= 0 ? "Within Budget Cap" : "Over Budget Cap",
            f: 'IF(K6>=0,"Within Budget Cap","Over Budget Cap")',
          }
        : staticBudgetLeft >= 0
          ? "Within Budget Cap"
          : "Over Budget Cap",
    },
    {
      c1: 13,
      c2: 14,
      title: "SAVINGS RATE & VAT",
      accent: "7C3AED",
      bg: "F5F3FF",
      border: "DDD6FE",
      text: "5B21B6",
      numFmt: PCT_FMT,
      value: f ? { t: "n" as const, v: staticSavingsRate, f: "IF(B6>0,H6/B6,0)" } : staticSavingsRate,
      sub: f
        ? {
            t: "s" as const,
            v: `VAT: ${staticTotalVat.toFixed(2)}`,
            f: `"VAT: "&TEXT('Master Ledger'!J${ledgerTotalRow},"#,##0.00")`,
          }
        : `VAT: ${staticTotalVat.toFixed(2)}`,
    },
  ];

  for (const card of kpiCards) {
    merges.push({ s: { r: 4, c: card.c1 }, e: { r: 4, c: card.c2 } });
    merges.push({ s: { r: 5, c: card.c1 }, e: { r: 5, c: card.c2 } });
    merges.push({ s: { r: 6, c: card.c1 }, e: { r: 6, c: card.c2 } });

    const hdrStyle = {
      font: { name: FONT_FAMILY, sz: 9, bold: true, color: { rgb: C_WHITE } },
      fill: { fgColor: { rgb: card.accent } },
      alignment: { vertical: "center", horizontal: "center" },
    };
    const valStyle = {
      font: { name: FONT_FAMILY, sz: 15, bold: true, color: { rgb: card.text } },
      fill: { fgColor: { rgb: card.bg } },
      numFmt: card.numFmt,
      border: {
        left: { style: "thin", color: { rgb: card.border } },
        right: { style: "thin", color: { rgb: card.border } },
      },
      alignment: { vertical: "center", horizontal: "center" },
    };
    const subStyle = {
      font: { name: FONT_FAMILY, sz: 9, color: { rgb: "475569" } },
      fill: { fgColor: { rgb: card.bg } },
      border: {
        bottom: { style: "thin", color: { rgb: card.border } },
        left: { style: "thin", color: { rgb: card.border } },
        right: { style: "thin", color: { rgb: card.border } },
      },
      alignment: { vertical: "center", horizontal: "center" },
    };

    fillRange(4, card.c1, 4, card.c2, hdrStyle);
    fillRange(5, card.c1, 5, card.c2, valStyle);
    fillRange(6, card.c1, 6, card.c2, subStyle);

    setCell(4, card.c1, card.title, hdrStyle);
    setCell(5, card.c1, card.value, valStyle);
    setCell(6, card.c1, card.sub, subStyle);
  }

  // ── ROW 8..24: CHART PLACEHOLDER MESSAGE (visible only if charts stripped) ─
  if (hasMatrix || hasCategories) {
    const chartPlaceholder = {
      font: { name: FONT_FAMILY, sz: 9, italic: true, color: { rgb: "94A3B8" } },
      fill: { fgColor: { rgb: "F1F5F9" } },
      alignment: { vertical: "center", horizontal: "center" },
    };
    setCell(16, 4, "Interactive Excel Charts render above in Microsoft Excel / LibreOffice", chartPlaceholder);
  }

  // ── ROW 26..37 (r=26..37): LOWER ANALYTICS TIER ─────────────────────────
  // Left Panel (B27:I38 -> r=26..37, c=1..8): TOP CATEGORIES & VISUAL SHARE
  const leftHdr = {
    font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: C_WHITE } },
    fill: { fgColor: { rgb: C_HEADER_BLUE } },
    alignment: { vertical: "center", horizontal: "left" },
  };
  merges.push({ s: { r: 26, c: 1 }, e: { r: 26, c: 8 } });
  fillRange(26, 1, 26, 8, leftHdr);
  setCell(26, 1, "  TOP CATEGORIES & SPENDING SHARE", leftHdr);

  const subColStyle = (align: "left" | "right" | "center") => ({
    font: { name: FONT_FAMILY, sz: 9, bold: true, color: { rgb: C_HEADER_NAVY } },
    fill: { fgColor: { rgb: C_SECTION_BG } },
    border: BORDER_DATA,
    alignment: { vertical: "center", horizontal: align },
  });
  merges.push({ s: { r: 27, c: 1 }, e: { r: 27, c: 3 } });
  fillRange(27, 1, 27, 3, subColStyle("left"));
  setCell(27, 1, "Category", subColStyle("left"));
  setCell(27, 4, "Entries", subColStyle("center"));
  merges.push({ s: { r: 27, c: 5 }, e: { r: 27, c: 6 } });
  fillRange(27, 5, 27, 6, subColStyle("right"));
  setCell(27, 5, "Total Amount", subColStyle("right"));
  setCell(27, 7, "Share %", subColStyle("right"));
  setCell(27, 8, "Visual Meter", subColStyle("left"));

  for (let i = 0; i < 8; i++) {
    const r = 28 + i;
    const catRow = 6 + i; // Category Breakdown starts at Excel row 6
    const cat = topCategories[i];
    const rowBg = i % 2 === 0 ? C_WHITE : C_ZEBRA;

    const txtStyle = {
      font: { name: FONT_FAMILY, sz: 9.5, color: { rgb: C_TITLE_DARK } },
      fill: { fgColor: { rgb: rowBg } },
      border: BORDER_DATA,
      alignment: { vertical: "center", horizontal: "left" },
    };
    const cntStyle = {
      ...txtStyle,
      alignment: { vertical: "center", horizontal: "center" },
    };
    const amtStyle = {
      ...txtStyle,
      numFmt: CURRENCY_FMT,
      alignment: { vertical: "center", horizontal: "right" },
    };
    const pctStyle = {
      ...txtStyle,
      numFmt: PCT_FMT,
      alignment: { vertical: "center", horizontal: "right" },
    };
    const barStyle = {
      font: { name: FONT_FAMILY, sz: 9, bold: true, color: { rgb: "0EA5E9" } },
      fill: { fgColor: { rgb: rowBg } },
      border: BORDER_DATA,
      alignment: { vertical: "center", horizontal: "left" },
    };

    merges.push({ s: { r, c: 1 }, e: { r, c: 3 } });
    merges.push({ s: { r, c: 5 }, e: { r, c: 6 } });
    fillRange(r, 1, r, 3, txtStyle);
    fillRange(r, 5, r, 6, amtStyle);

    if (cat) {
      const barStr = "█".repeat(Math.min(12, Math.max(1, Math.round(cat.share * 24))));
      setCell(
        r,
        1,
        f && hasCategories
          ? { t: "s", v: cat.name, f: `IF('Category Breakdown'!B${catRow}="TOTAL CATEGORIES","",'Category Breakdown'!B${catRow})` }
          : cat.name,
        txtStyle
      );
      setCell(
        r,
        4,
        f && hasCategories
          ? { t: "n", v: cat.entries, f: `IF(B${r + 1}="","",'Category Breakdown'!C${catRow})` }
          : cat.entries,
        cntStyle
      );
      setCell(
        r,
        5,
        f && hasCategories
          ? { t: "n", v: cat.amount, f: `IF(B${r + 1}="","",'Category Breakdown'!D${catRow})` }
          : cat.amount,
        amtStyle
      );
      setCell(
        r,
        7,
        f && hasCategories
          ? { t: "n", v: cat.share, f: `IF(B${r + 1}="",0,'Category Breakdown'!E${catRow})` }
          : cat.share,
        pctStyle
      );
      setCell(
        r,
        8,
        f && hasCategories
          ? { t: "s", v: barStr, f: `IF(B${r + 1}="","",REPT("█",MIN(12,MAX(1,ROUND(H${r + 1}*24,0)))))` }
          : barStr,
        barStyle
      );
    } else {
      setCell(r, 1, "", txtStyle);
      setCell(r, 4, "", cntStyle);
      setCell(r, 5, "", amtStyle);
      setCell(r, 7, "", pctStyle);
      setCell(r, 8, "", barStyle);
    }
  }

  // Right Panel (K27:O38 -> r=26..37, c=10..14): BUDGET HEALTH & GOALS
  const rightHdr = {
    font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: C_WHITE } },
    fill: { fgColor: { rgb: C_HEADER_EMERALD } },
    alignment: { vertical: "center", horizontal: "left" },
  };
  merges.push({ s: { r: 26, c: 10 }, e: { r: 26, c: 14 } });
  fillRange(26, 10, 26, 14, rightHdr);
  setCell(26, 10, "  BUDGET HEALTH & FINANCIAL GOALS", rightHdr);

  merges.push({ s: { r: 27, c: 10 }, e: { r: 27, c: 11 } });
  fillRange(27, 10, 27, 11, subColStyle("left"));
  setCell(27, 10, "Tracker / Goal", subColStyle("left"));
  setCell(27, 12, "Progress", subColStyle("right"));
  merges.push({ s: { r: 27, c: 13 }, e: { r: 27, c: 14 } });
  fillRange(27, 13, 27, 14, subColStyle("left"));
  setCell(27, 13, "Status Meter", subColStyle("left"));

  const budgetUsedPct = budgetAllowance > 0 ? staticExpense / budgetAllowance : 0;
  // Row 28 (r=28): Overall Budget Utilization
  const trackerRows: Array<{
    label: string | { t: "s"; f: string; v?: string };
    pct: number | { t: "n"; f: string; v?: number };
    bar: string | { t: "s"; f: string; v?: string };
    color: string;
  }> = [
    {
      label: "Expense Budget Used",
      pct: f
        ? {
            t: "n",
            v: budgetUsedPct,
            f: `IF(('Parameters'!$B$8*${budgetMultiplier})>0,E6/('Parameters'!$B$8*${budgetMultiplier}),0)`,
          }
        : budgetUsedPct,
      bar: f
        ? {
            t: "s",
            v:
              "█".repeat(Math.min(12, Math.round(budgetUsedPct * 12))) +
              "░".repeat(Math.max(0, 12 - Math.min(12, Math.round(budgetUsedPct * 12)))),
            f: `REPT("█",MIN(12,ROUND(M29*12,0)))&REPT("░",MAX(0,12-MIN(12,ROUND(M29*12,0))))&IF(M29>1," OVER","")`,
          }
        : "█".repeat(Math.min(12, Math.round(budgetUsedPct * 12))) + "░".repeat(Math.max(0, 12 - Math.min(12, Math.round(budgetUsedPct * 12)))),
      color: "D97706",
    },
  ];

  for (let gi = 0; gi < 7; gi++) {
    const g = goals[gi];
    const gExcelRow = 6 + gi;
    const rExcel = 30 + gi; // Excel row 30..36
    if (g) {
      const pct = g.target > 0 ? g.current / g.target : 0;
      const barStr =
        "█".repeat(Math.min(12, Math.round(pct * 12))) +
        "░".repeat(Math.max(0, 12 - Math.min(12, Math.round(pct * 12))));
      trackerRows.push({
        label: f && hasGoals ? { t: "s", v: g.name, f: `'Financial Goals'!B${gExcelRow}` } : g.name,
        pct: f && hasGoals ? { t: "n", v: pct, f: `'Financial Goals'!F${gExcelRow}` } : pct,
        bar: f && hasGoals
          ? { t: "s", v: barStr, f: `REPT("█",MIN(12,ROUND(M${rExcel}*12,0)))&REPT("░",MAX(0,12-MIN(12,ROUND(M${rExcel}*12,0))))` }
          : barStr,
        color: "059669",
      });
    }
  }

  for (let i = 0; i < 8; i++) {
    const r = 28 + i;
    const rowBg = i % 2 === 0 ? C_WHITE : C_ZEBRA;
    const item = trackerRows[i];

    const lblStyle = {
      font: { name: FONT_FAMILY, sz: 9.5, bold: i === 0, color: { rgb: C_TITLE_DARK } },
      fill: { fgColor: { rgb: rowBg } },
      border: BORDER_DATA,
      alignment: { vertical: "center", horizontal: "left" },
    };
    const pctStyle = {
      font: { name: FONT_FAMILY, sz: 9.5, bold: i === 0, color: { rgb: C_TITLE_DARK } },
      fill: { fgColor: { rgb: rowBg } },
      border: BORDER_DATA,
      numFmt: PCT_FMT,
      alignment: { vertical: "center", horizontal: "right" },
    };
    const barStyle = {
      font: { name: FONT_FAMILY, sz: 9, bold: true, color: { rgb: item?.color || "059669" } },
      fill: { fgColor: { rgb: rowBg } },
      border: BORDER_DATA,
      alignment: { vertical: "center", horizontal: "left" },
    };

    merges.push({ s: { r, c: 10 }, e: { r, c: 11 } });
    merges.push({ s: { r, c: 13 }, e: { r, c: 14 } });
    fillRange(r, 10, r, 11, lblStyle);
    fillRange(r, 13, r, 14, barStyle);

    if (item) {
      setCell(r, 10, item.label, lblStyle);
      setCell(r, 12, item.pct, pctStyle);
      setCell(r, 13, item.bar, barStyle);
    } else {
      setCell(r, 10, "", lblStyle);
      setCell(r, 12, "", pctStyle);
      setCell(r, 13, "", barStyle);
    }
  }

  ws["!ref"] = "A1:P55";
  ws["!merges"] = merges;
  ws["!views"] = [{ showGridLines: false }];
  ws["!cols"] = [
    { wch: 2.5 }, // A margin
    { wch: 15 },  // B
    { wch: 15 },  // C
    { wch: 2 },   // D gutter
    { wch: 15 },  // E
    { wch: 15 },  // F
    { wch: 2 },   // G gutter
    { wch: 15 },  // H
    { wch: 15 },  // I
    { wch: 2 },   // J gutter
    { wch: 16 },  // K
    { wch: 15 },  // L
    { wch: 2 },   // M gutter
    { wch: 15 },  // N
    { wch: 15 },  // O
    { wch: 2.5 }, // P margin
  ];

  const rows: { hpt: number }[] = [];
  for (let r = 0; r <= 55; r++) {
    if (r === 0) rows[r] = { hpt: 8 };
    else if (r === 1) rows[r] = { hpt: 28 };
    else if (r === 2) rows[r] = { hpt: 18 };
    else if (r === 3 || r === 7 || r === 25 || r === 38) rows[r] = { hpt: 12 };
    else if (r === 4) rows[r] = { hpt: 20 };
    else if (r === 5) rows[r] = { hpt: 32 };
    else if (r === 6) rows[r] = { hpt: 18 };
    else if (r === 26 || r === 27) rows[r] = { hpt: 22 };
    else if (r >= 28 && r <= 35) rows[r] = { hpt: 20 };
    else rows[r] = { hpt: 18 };
  }
  ws["!rows"] = rows;
  return ws;
}

export async function exportPacificBudgetWorkbook(state: BudgetState, opts: ExcelExportOptions): Promise<string> {
  const wb = XLSX.utils.book_new();
  const filteredTxs = filterTransactions(state, opts);
  const f = opts.includeFormulas;
  const periodLabel =
    opts.scope === "current-month"
      ? `${MONTHS[opts.selectedMonth]} ${opts.selectedYear}`
      : opts.scope === "full-year"
        ? `Full Year ${opts.selectedYear}`
        : "All History";
  const generatedStamp = `Generated: ${new Date().toLocaleString()} | Scope: ${periodLabel} | Account: ${opts.sourceFilter} | Live Formulas: ${f ? "ON (Interactive App Mode)" : "OFF (Static Values)"}`;
  const companyBanner = (title: string) => [
    [opts.workspaceName.toUpperCase() + " — PACIFIC BUDGET"],
    [title],
    [generatedStamp],
    [],
  ];

  // Reserve 50 blank interactive entry rows at the bottom of Master Ledger so users
  // can keep logging transactions directly in Microsoft Excel and watch all sheets recalculate!
  const BLANK_ENTRY_ROWS = f ? 50 : 0;
  const ledgerDataStart = 6; // 1-indexed Excel row 6 (index 5)
  const ledgerDataEnd = ledgerDataStart + filteredTxs.length + BLANK_ENTRY_ROWS - 1;
  const ledgerTotalRow = ledgerDataEnd + 1;

  // ── SHEET 1: PARAMETERS & RULES (Live Control Panel inside Excel) ────────
  const paramRows: any[][] = [
    ...companyBanner("LIVE CONTROL PANEL — EDIT PARAMETERS BELOW TO RECALCULATE ENTIRE WORKBOOK"),
    ["Parameter", "Value", "Description"],
    ["Currency Symbol", state.currency, "Display currency for this workspace"],
    ["Monthly Income Target", state.monthlyIncomeBudget, "Editable target used in Executive Summary & 12-Month Matrix"],
    ["Monthly Expense Budget", state.monthlyExpenseBudget, "Editable cap used in Budget Variance & Safe-to-Spend formulas"],
    ["VAT Rate", state.vatRate, "Editable VAT decimal rate (e.g. 0.075 = 7.5%) used in Master Ledger"],
    ["Report Year", opts.selectedYear, "Active reporting year for the 12-Month Matrix"],
  ];
  const wsParams = XLSX.utils.aoa_to_sheet(paramRows);
  wsParams["!cols"] = [{ wch: 26 }, { wch: 18 }, { wch: 58 }];
  styleWorksheetCorporate(wsParams, 4, [1], []);
  if (wsParams["B9"]) wsParams["B9"].s = { ...(wsParams["B9"].s || {}), numFmt: PCT_FMT };
  if (wsParams["B10"]) wsParams["B10"].s = { ...(wsParams["B10"].s || {}), numFmt: "0" };

  // ── SHEET 2: MASTER LEDGER (Interactive Transaction Entry Sheet) ─────────
  const ledgerHeader = [
    "S/N",
    "Date (YYYY-MM-DD)",
    "Month Key",
    "Type",
    "Description",
    "Category",
    "Source / Account",
    "Amount",
    "VAT Mode",
    "VAT Amount",
    "Net Amount",
    "Notes",
  ];
  const ledgerRows: any[][] = [...companyBanner(`MASTER FINANCIAL LEDGER (${periodLabel})`), ledgerHeader];

  for (let i = 0; i < filteredTxs.length; i++) {
    const tx = filteredTxs[i];
    const rowNum = ledgerDataStart + i;
    const vat = getVatDetails(tx.amount, tx.vat, state.vatRate);
    const vatAmt = Math.round(vat.vatAmount * 100) / 100;
    const netAmt = Math.round(vat.totalAmount * 100) / 100;
    ledgerRows.push([
      i + 1,
      tx.date,
      f ? { t: "s", v: tx.date.slice(0, 7), f: `IF(B${rowNum}="","",LEFT(B${rowNum},7))` } : tx.date.slice(0, 7),
      tx.type,
      tx.name,
      tx.category,
      tx.source || "",
      tx.amount,
      vat.vatMode,
      f
        ? {
            t: "n",
            v: vatAmt,
            f: `IF(I${rowNum}="yes",H${rowNum}*'Parameters'!$B$9,IF(I${rowNum}="add",H${rowNum}-(H${rowNum}/(1+'Parameters'!$B$9)),IF(I${rowNum}="reverse",H${rowNum}*'Parameters'!$B$9,0)))`,
          }
        : vatAmt,
      f
        ? { t: "n", v: netAmt, f: `IF(I${rowNum}="yes",H${rowNum}+J${rowNum},H${rowNum})` }
        : netAmt,
      tx.notes || "",
    ]);
  }

  // Add 50 pre-wired blank interactive rows so user can keep operating in Excel!
  for (let b = 0; b < BLANK_ENTRY_ROWS; b++) {
    const rowNum = ledgerDataStart + filteredTxs.length + b;
    ledgerRows.push([
      filteredTxs.length + b + 1,
      "",
      { t: "s", f: `IF(B${rowNum}="","",LEFT(B${rowNum},7))` },
      "",
      "",
      "",
      "",
      "",
      "no",
      {
        t: "n",
        f: `IF(H${rowNum}="",0,IF(I${rowNum}="yes",H${rowNum}*'Parameters'!$B$9,IF(I${rowNum}="add",H${rowNum}-(H${rowNum}/(1+'Parameters'!$B$9)),IF(I${rowNum}="reverse",H${rowNum}*'Parameters'!$B$9,0))))`,
      },
      { t: "n", f: `IF(H${rowNum}="",0,IF(I${rowNum}="yes",H${rowNum}+J${rowNum},H${rowNum}))` },
      "",
    ]);
  }

  const staticTotalAmt = filteredTxs.reduce((s, t) => s + t.amount, 0);
  const staticTotalVat = filteredTxs.reduce((s, t) => s + getVatDetails(t.amount, t.vat, state.vatRate).vatAmount, 0);
  ledgerRows.push([
    "",
    "TOTAL LEDGER",
    "",
    "",
    "",
    "",
    "",
    f ? { t: "n", v: staticTotalAmt, f: `SUM(H${ledgerDataStart}:H${ledgerDataEnd})` } : staticTotalAmt,
    "",
    f ? { t: "n", v: staticTotalVat, f: `SUM(J${ledgerDataStart}:J${ledgerDataEnd})` } : staticTotalVat,
    f ? { t: "n", v: staticTotalAmt, f: `SUM(K${ledgerDataStart}:K${ledgerDataEnd})` } : staticTotalAmt,
    "Add new entries in blank rows above — Summary updates automatically",
  ]);

  const wsLedger = XLSX.utils.aoa_to_sheet(ledgerRows);
  wsLedger["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 11 },
    { wch: 14 },
    { wch: 28 },
    { wch: 20 },
    { wch: 16 },
    { wch: 15 },
    { wch: 10 },
    { wch: 14 },
    { wch: 15 },
    { wch: 28 },
  ];
  styleWorksheetCorporate(wsLedger, 4, [7, 9, 10], []);

  // ── SHEET 3: DASHBOARD (Executive Visual Command Center) ─────────────────
  const incomeTxs = filteredTxs.filter((t) => t.type === "income" || t.type === "reimbursement");
  const expenseTxs = filteredTxs.filter((t) => t.type === "expense" || t.type === "advance");
  const staticIncome = incomeTxs.reduce((s, t) => s + t.amount, 0);
  const staticExpense = expenseTxs.reduce((s, t) => s + t.amount, 0);
  const budgetMultiplier = opts.scope === "full-year" ? 12 : 1;

  // ── SHEET 4: 12-MONTH MATRIX (Live SUMIFS Matrix) ────────────────────────
  const matrixRows: any[][] = [
    ...companyBanner(`12-MONTH CASHFLOW & BUDGET MATRIX (${opts.selectedYear})`),
    ["Month", "Month Key", "Income", "Expenses", "Net Cashflow", "Expense Budget", "Budget Variance"],
  ];
  MONTHS.forEach((mName, idx) => {
    const r = 6 + idx;
    const ym = `${opts.selectedYear}-${String(idx + 1).padStart(2, "0")}`;
    const mInc = filteredTxs
      .filter((t) => t.date?.startsWith(ym) && (t.type === "income" || t.type === "reimbursement"))
      .reduce((s, t) => s + t.amount, 0);
    const mExp = filteredTxs
      .filter((t) => t.date?.startsWith(ym) && (t.type === "expense" || t.type === "advance"))
      .reduce((s, t) => s + t.amount, 0);

    matrixRows.push([
      mName,
      ym,
      f
        ? {
            t: "n",
            v: mInc,
            f: `SUMIFS('Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd},'Master Ledger'!$C$${ledgerDataStart}:$C$${ledgerDataEnd},B${r},'Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"income")`,
          }
        : mInc,
      f
        ? {
            t: "n",
            v: mExp,
            f: `SUMIFS('Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd},'Master Ledger'!$C$${ledgerDataStart}:$C$${ledgerDataEnd},B${r},'Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"expense")`,
          }
        : mExp,
      f ? { t: "n", v: mInc - mExp, f: `C${r}-D${r}` } : mInc - mExp,
      f ? { t: "n", v: state.monthlyExpenseBudget, f: "'Parameters'!$B$8" } : state.monthlyExpenseBudget,
      f ? { t: "n", v: state.monthlyExpenseBudget - mExp, f: `F${r}-D${r}` } : state.monthlyExpenseBudget - mExp,
    ]);
  });
  matrixRows.push([
    "TOTAL ANNUAL",
    "",
    f ? { t: "n", v: staticIncome, f: "SUM(C6:C17)" } : staticIncome,
    f ? { t: "n", v: staticExpense, f: "SUM(D6:D17)" } : staticExpense,
    f ? { t: "n", v: staticIncome - staticExpense, f: "SUM(E6:E17)" } : staticIncome - staticExpense,
    f ? { t: "n", v: state.monthlyExpenseBudget * 12, f: "SUM(F6:F17)" } : state.monthlyExpenseBudget * 12,
    f ? { t: "n", v: state.monthlyExpenseBudget * 12 - staticExpense, f: "SUM(G6:G17)" } : state.monthlyExpenseBudget * 12 - staticExpense,
  ]);
  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixRows);
  wsMatrix["!cols"] = [{ wch: 16 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  styleWorksheetCorporate(wsMatrix, 4, [2, 3, 4, 5, 6], []);

  // ── SHEET 5: CATEGORY BREAKDOWN (Sorted by Highest Total Amount) ─────────
  const catStatsMap = new Map<string, { amount: number; entries: number }>();
  for (const tx of filteredTxs) {
    if (!tx.category) continue;
    const prev = catStatsMap.get(tx.category) || { amount: 0, entries: 0 };
    prev.amount += tx.amount;
    prev.entries += 1;
    catStatsMap.set(tx.category, prev);
  }
  const allCats = Array.from(catStatsMap.keys()).sort(
    (a, b) => (catStatsMap.get(b)?.amount || 0) - (catStatsMap.get(a)?.amount || 0)
  );
  const catRows: any[][] = [
    ...companyBanner(`CATEGORY SPENDING & INCOME BREAKDOWN (${periodLabel})`),
    ["S/N", "Category", "Entries", "Total Amount", "% Share"],
  ];
  const catStart = 6;
  const catEnd = Math.max(catStart, catStart + allCats.length - 1);
  allCats.forEach((cat, i) => {
    const r = catStart + i;
    const stats = catStatsMap.get(cat)!;
    const share = staticTotalAmt > 0 ? stats.amount / staticTotalAmt : 0;
    catRows.push([
      i + 1,
      cat,
      f ? { t: "n", v: stats.entries, f: `COUNTIF('Master Ledger'!$F$${ledgerDataStart}:$F$${ledgerDataEnd},B${r})` } : stats.entries,
      f ? { t: "n", v: stats.amount, f: `SUMIF('Master Ledger'!$F$${ledgerDataStart}:$F$${ledgerDataEnd},B${r},'Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd})` } : stats.amount,
      f ? { t: "n", v: share, f: `IF($D$${catEnd + 1}>0,D${r}/$D$${catEnd + 1},0)` } : share,
    ]);
  });
  catRows.push([
    "",
    "TOTAL CATEGORIES",
    f && allCats.length > 0 ? { t: "n", v: filteredTxs.length, f: `SUM(C${catStart}:C${catEnd})` } : filteredTxs.length,
    f && allCats.length > 0 ? { t: "n", v: staticTotalAmt, f: `SUM(D${catStart}:D${catEnd})` } : staticTotalAmt,
    1,
  ]);
  const wsCats = XLSX.utils.aoa_to_sheet(catRows);
  wsCats["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 12 }, { wch: 18 }, { wch: 12 }];
  styleWorksheetCorporate(wsCats, 4, [3], [4]);

  // ── SHEET 6: BUDGETS & BILLS ─────────────────────────────────────────────
  const bills = state.plannedBills || [];
  const billRows: any[][] = [
    ...companyBanner(`PLANNED BILLS & CATEGORY BUDGETS (${periodLabel})`),
    ["S/N", "Bill / Budget Name", "Category", "Planned Amount", "Actual Spent", "Remaining / (Over)", "Status"],
  ];
  bills.forEach((b, i) => {
    const r = 6 + i;
    const actual = filteredTxs
      .filter((t) => t.type === "expense" && t.category === b.category)
      .reduce((s, t) => s + t.amount, 0);
    const billStatus = actual > b.amount ? "Over Budget" : actual === b.amount ? "Settled" : "On Track";
    billRows.push([
      i + 1,
      b.name,
      b.category,
      b.amount,
      f
        ? {
            t: "n",
            v: actual,
            f: `SUMIFS('Master Ledger'!$H$${ledgerDataStart}:$H$${ledgerDataEnd},'Master Ledger'!$F$${ledgerDataStart}:$F$${ledgerDataEnd},C${r},'Master Ledger'!$D$${ledgerDataStart}:$D$${ledgerDataEnd},"expense")`,
          }
        : actual,
      f ? { t: "n", v: b.amount - actual, f: `D${r}-E${r}` } : b.amount - actual,
      f ? { t: "s", v: billStatus, f: `IF(E${r}>D${r},"Over Budget",IF(E${r}=D${r},"Settled","On Track"))` } : billStatus,
    ]);
  });
  const wsBills = XLSX.utils.aoa_to_sheet(billRows);
  wsBills["!cols"] = [{ wch: 6 }, { wch: 26 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 14 }];
  styleWorksheetCorporate(wsBills, 4, [3, 4, 5], []);

  // ── SHEET 7: FINANCIAL GOALS ─────────────────────────────────────────────
  const goals = state.goals || [];
  const goalRows: any[][] = [
    ...companyBanner("FINANCIAL GOALS & SAVINGS GUARDRAILS"),
    ["S/N", "Goal Name", "Current Saved", "Target Amount", "Remaining", "Progress %", "Deadline", "Guardrail Mode"],
  ];
  goals.forEach((g, i) => {
    const r = 6 + i;
    const gRem = Math.max(0, g.targetAmount - g.currentAmount);
    const gPct = g.targetAmount > 0 ? g.currentAmount / g.targetAmount : 0;
    goalRows.push([
      i + 1,
      g.name,
      g.currentAmount,
      g.targetAmount,
      f ? { t: "n", v: gRem, f: `MAX(0,D${r}-C${r})` } : gRem,
      f ? { t: "n", v: gPct, f: `IF(D${r}>0,C${r}/D${r},0)` } : gPct,
      g.deadline || "—",
      g.guardrails?.enforcement === "strict_block" ? "Strict Lock" : "Warn & Override",
    ]);
  });
  const wsGoals = XLSX.utils.aoa_to_sheet(goalRows);
  wsGoals["!cols"] = [{ wch: 6 }, { wch: 26 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 18 }];
  styleWorksheetCorporate(wsGoals, 4, [2, 3, 4], [5]);

  // Assemble Dashboard sheet using sorted categories & goals
  const scope = opts.informationScope;
  const hasMatrix = scope === "all" || scope === "ledger-summary";
  const hasCategories = scope === "all" || scope === "ledger-summary";
  const hasGoals = scope === "all" || scope === "goals-savings";
  const wsDashboard = buildDashboardSheet({
    workspaceName: opts.workspaceName,
    periodLabel,
    sourceFilter: opts.sourceFilter,
    includeFormulas: f,
    ledgerDataStart,
    ledgerDataEnd,
    ledgerTotalRow,
    budgetMultiplier,
    monthlyExpenseBudget: state.monthlyExpenseBudget,
    staticIncome,
    staticExpense,
    staticTotalVat,
    incomeCount: incomeTxs.length,
    expenseCount: expenseTxs.length,
    topCategories: allCats.slice(0, 8).map((cat) => {
      const st = catStatsMap.get(cat)!;
      return {
        name: cat,
        entries: st.entries,
        amount: st.amount,
        share: staticTotalAmt > 0 ? st.amount / staticTotalAmt : 0,
      };
    }),
    goals: goals.slice(0, 7).map((g) => ({
      name: g.name,
      current: g.currentAmount,
      target: g.targetAmount,
    })),
    hasMatrix,
    hasCategories,
    hasGoals,
  });

  // Assemble sheets based on selected informationScope
  if (scope === "all" || scope === "ledger-summary") {
    XLSX.utils.book_append_sheet(wb, wsDashboard, "Dashboard");
    XLSX.utils.book_append_sheet(wb, wsParams, "Parameters");
    XLSX.utils.book_append_sheet(wb, wsLedger, "Master Ledger");
    XLSX.utils.book_append_sheet(wb, wsMatrix, "12-Month Matrix");
    XLSX.utils.book_append_sheet(wb, wsCats, "Category Breakdown");
  }
  if (scope === "all" || scope === "budgets-bills") {
    if (scope === "budgets-bills") {
      XLSX.utils.book_append_sheet(wb, wsParams, "Parameters");
      XLSX.utils.book_append_sheet(wb, wsLedger, "Master Ledger");
    }
    XLSX.utils.book_append_sheet(wb, wsBills, "Budgets & Bills");
  }
  if (scope === "all" || scope === "goals-savings") {
    XLSX.utils.book_append_sheet(wb, wsGoals, "Financial Goals");
  }
  if (scope === "vat-report") {
    XLSX.utils.book_append_sheet(wb, wsDashboard, "Dashboard");
    XLSX.utils.book_append_sheet(wb, wsParams, "Parameters");
    XLSX.utils.book_append_sheet(wb, wsLedger, "Master Ledger");
  }

  const safeWs = opts.workspaceName.replace(/[^a-zA-Z0-9_-]/g, "_");
  const filename = `Pacific-Budget-${safeWs}-${periodLabel.replace(/\s+/g, "-")}.xlsx`;

  const rawArray = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  const finalBytes =
    wb.SheetNames[0] === "Dashboard"
      ? await enhanceDashboardWorkbook(rawArray, {
          includeMatrixCharts: hasMatrix,
          includeCategoryChart: hasCategories,
          categoryRowCount: allCats.length,
          selectedYear: opts.selectedYear,
          periodLabel,
        })
      : new Uint8Array(rawArray);

  const blob = new Blob([new Uint8Array(finalBytes)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
