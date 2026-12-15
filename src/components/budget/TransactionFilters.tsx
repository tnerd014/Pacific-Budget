import { useBudget, type Transaction } from "@/lib/budget-store";
import { useMemo } from "react";
import { t, translateCategory, getLocalizedMonth } from "@/lib/i18n";

export interface Filters {
  search: string;
  category: string | null;
  source: string | null;
  month: number | null;
  year: number | null;
}

export function defaultFilters(): Filters {
  return { search: "", category: null, source: null, month: null, year: null };
}

export function applyFilters(transactions: Transaction[], filters: Filters) {
  return transactions.filter(t => {
    if (filters.search) {
      const searchStr = filters.search.toLowerCase();
      const matchesName = t.name.toLowerCase().includes(searchStr);
      const matchesAmount = String(t.amount) === searchStr || String(t.amount).includes(searchStr);
      if (!matchesName && !matchesAmount) return false;
    }
    if (filters.category && t.category !== filters.category) return false;
    if (filters.source && (t.source ?? "") !== filters.source) return false;
    if (filters.month !== null) {
      const d = new Date(t.date);
      if (d.getMonth() !== filters.month) return false;
    }
    if (filters.year !== null) {
      const d = new Date(t.date);
      if (d.getFullYear() !== filters.year) return false;
    }
    return true;
  });
}

export function getPreviousPeriodFilters(filters: Filters): Filters | null {
  if (filters.month === null && filters.year === null) return null; // No time filter = no trend

  const prev = { ...filters };
  if (prev.month !== null && prev.year !== null) {
    if (prev.month === 0) {
      prev.month = 11;
      prev.year -= 1;
    } else {
      prev.month -= 1;
    }
  } else if (prev.year !== null) {
    prev.year -= 1;
  } else if (prev.month !== null) {
    const currentYear = new Date().getFullYear();
    if (prev.month === 0) {
      prev.month = 11;
      prev.year = currentYear - 1;
    } else {
      prev.month -= 1;
      prev.year = currentYear;
    }
  }
  return prev;
}

export function calculateTrend(currentAmount: number, previousAmount: number, labelSuffix = ""): { text: string; isUp: boolean; trendColor?: string } | null {
  if (previousAmount === 0) {
    if (currentAmount === 0) return null;
    return { text: `+100% ${labelSuffix}`.trim(), isUp: true };
  }
  const pct = ((currentAmount - previousAmount) / previousAmount) * 100;
  const isUp = pct >= 0;
  return {
    text: `${isUp ? "+" : ""}${pct.toFixed(1)}% ${labelSuffix}`.trim(),
    isUp,
  };
}

import { Search, ChevronDown, X } from "lucide-react";

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December"
];

function getYearRange() {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear + 1; y >= currentYear - 5; y--) years.push(y);
  return years;
}

export function FiltersBar({ filters, onChange, type }: { filters: Filters; onChange: (f: Filters) => void; type?: string | string[] }) {
  const transactions = useBudget((s) => s.transactions);
  const globalSources = useBudget((s) => s.sources);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  // Sources — derived dynamically from actual transactions (filtered by type if needed)
  const scopedTransactions = useMemo(
    () => type
      ? transactions.filter(t => Array.isArray(type) ? type.includes(t.type) : t.type === type)
      : transactions,
    [transactions, type]
  );

  // Categories — only show categories that appear in real transactions (scoped by page type)
  const categories = useMemo(
    () => Array.from(new Set(scopedTransactions.map(t => t.category).filter(Boolean))).sort(),
    [scopedTransactions]
  );
  const sources = useMemo(
    () => {
      const txSources = scopedTransactions.map(t => t.source).filter((src): src is string => !!src);
      return Array.from(new Set([...globalSources, ...txSources])).sort();
    },
    [scopedTransactions, globalSources]
  );

  const years = getYearRange();
  const hasActiveFilters = filters.category || filters.source || filters.month !== null || filters.year !== null || filters.search;

  const clearAll = () => onChange({ search: "", category: null, source: null, month: null, year: null });

  return (
    <div className="flex flex-col gap-2 bg-card p-2 rounded-2xl shadow-sm border border-border/60">

      {/* Row 1: Search + Clear */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center bg-background border border-border/60 rounded-xl px-3 py-2.5 focus-within:ring-1 focus-within:ring-primary focus-within:border-primary transition-colors">
          <Search className="text-muted-foreground h-4 w-4 mr-2.5 shrink-0" />
          <input
            type="text"
            placeholder={t("filters.searchEntries", appLanguage)}
            className="bg-transparent border-none outline-none w-full text-[13px] font-medium placeholder:font-normal placeholder:text-muted-foreground"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
          />
          {filters.search && (
            <button onClick={() => onChange({ ...filters, search: "" })} className="ml-1 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {hasActiveFilters && (
          <button
            onClick={clearAll}
            className="shrink-0 flex items-center gap-1 px-3 py-2.5 bg-destructive/10 text-destructive border border-destructive/20 rounded-xl text-[12px] font-semibold hover:bg-destructive/20 transition-colors"
          >
            <X className="h-3.5 w-3.5" /> {t("filters.clear", appLanguage)}
          </button>
        )}
      </div>

      {/* Row 2: Category + Source + Month + Year */}
      <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-0.5">

        {/* Category */}
        <div className="relative shrink-0 min-w-[110px] flex-1">
          <select
            className="w-full appearance-none bg-background border border-border/60 rounded-xl pl-3 pr-8 py-2.5 text-[12px] font-medium outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
            value={filters.category || ""}
            onChange={(e) => onChange({ ...filters, category: e.target.value || null })}
          >
            <option value="">{t("filters.allCategories", appLanguage)}</option>
            {categories.map(c => <option key={c} value={c}>{translateCategory(c, appLanguage)}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        </div>

        {/* Source */}
        <div className="relative shrink-0 min-w-[100px]">
          <select
            className="w-full appearance-none bg-background border border-border/60 rounded-xl pl-3 pr-8 py-2.5 text-[12px] font-medium outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
            value={filters.source || ""}
            onChange={(e) => onChange({ ...filters, source: e.target.value || null })}
          >
            <option value="">{t("filters.allSources", appLanguage)}</option>
            {sources.map(src => <option key={src} value={src}>{src}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        </div>

        {/* Month */}
        <div className="relative shrink-0 min-w-[100px]">
          <select
            className="w-full appearance-none bg-background border border-border/60 rounded-xl pl-3 pr-8 py-2.5 text-[12px] font-medium outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
            value={filters.month !== null ? String(filters.month) : ""}
            onChange={(e) => onChange({ ...filters, month: e.target.value !== "" ? Number(e.target.value) : null })}
          >
            <option value="">{t("filters.allMonths", appLanguage)}</option>
            {MONTHS.map((m, i) => <option key={m} value={i}>{getLocalizedMonth(i, appLanguage)}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        </div>

        {/* Year */}
        <div className="relative shrink-0 min-w-[78px]">
          <select
            className="w-full appearance-none bg-background border border-border/60 rounded-xl pl-3 pr-8 py-2.5 text-[12px] font-medium outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
            value={filters.year !== null ? String(filters.year) : ""}
            onChange={(e) => onChange({ ...filters, year: e.target.value !== "" ? Number(e.target.value) : null })}
          >
            <option value="">{t("filters.allYears", appLanguage)}</option>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        </div>

      </div>
    </div>
  );
}
