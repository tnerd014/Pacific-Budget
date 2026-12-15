import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { Pencil, Trash2, X, Receipt, ArrowUpDown, ArrowUp, ArrowDown, Scale, MoreVertical } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/budget/EmptyState";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// Lazy-load the heavy dialogs so they don't ship in the initial JS bundle
// of every route that renders a TransactionsTable (income, expenses,
// transactions, advances, transfers). This makes route mounts on mobile
// noticeably faster.
const BulkEditDialog = lazy(() =>
  import("@/components/budget/BulkEditDialog").then((m) => ({ default: m.BulkEditDialog }))
);
const TransactionDialog = lazy(() =>
  import("@/components/budget/TransactionDialog").then((m) => ({ default: m.TransactionDialog }))
);
const TransactionViewDialog = lazy(() =>
  import("@/components/budget/TransactionViewDialog").then((m) => ({ default: m.TransactionViewDialog }))
);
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
import { budgetActions, formatMoney, useBudget, getVatDetails, type Transaction } from "@/lib/budget-store";
import { formatDateForDisplay } from "@/lib/date-format";
import { useIsMobile } from "@/hooks/use-mobile";
import { haptic } from "@/lib/haptics";
import { t, translateCategory } from "@/lib/i18n";

// How many rows to add each time the user scrolls to the bottom.
const PAGE_STEP = 30;

function VatColumnBadge({ t: tx, vatRate, isDesktop, currency }: { t: Transaction; vatRate: number; isDesktop?: boolean; currency: string }) {
  const details = getVatDetails(tx.amount, tx.vat, vatRate);

  if (!details.hasVat) {
    if (isDesktop) {
      return <span className="text-muted-foreground/30 text-xs select-none">—</span>;
    }
    return null;
  }
  
  const isReverse = details.vatMode === "reverse";
  const isExclusive = details.vatMode === "yes";
  const typeLabel = isReverse ? "Self-Tax" : isExclusive ? "+VAT" : "Incl.";

  // For Expense transactions (VAT paid or self-assessed):
  if (tx.type === "expense") {
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase border cursor-help ${
          isReverse
            ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/20"
            : "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/20"
        }`}
        title={
          isReverse
            ? `Self-Taxed VAT (Reverse Charge): +${formatMoney(details.vatAmount, currency)} to remit`
            : isExclusive
            ? `Deductible Input VAT: +${formatMoney(details.vatAmount, currency)} added on top of subtotal`
            : `Deductible Input VAT: ${formatMoney(details.vatAmount, currency)} included in total`
        }
      >
        {typeLabel}
      </span>
    );
  }

  // For Income transactions (Sales tax collected):
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 cursor-help"
      title={`Income VAT (${isExclusive ? "+VAT Exclusive" : "Inclusive"}): +${formatMoney(details.vatAmount, currency)} collected on sales`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
      {typeLabel}
    </span>
  );
}

const DesktopRow = React.memo(({ t: tx, isSelected, currency, vatRate, dateDisplayFormat, showVatAmount, isVatMode, onRowClick, openView, openEdit, toggleSelect, setDeleteTarget, appLanguage }: any) => {
  const details = getVatDetails(tx.amount, tx.vat, vatRate);
  const vatRemitted = tx.vatAllocations?.reduce((a: number, x: any) => a + x.amount, 0) || 0;
  return (
    <tr
      className={`group transition-colors ${isSelected ? "bg-primary/5" : onRowClick ? "cursor-pointer md:hover:bg-muted/30 active:bg-muted/30" : "md:hover:bg-muted/10 active:bg-muted/10"}`}
      onClick={() => openView(tx)}
    >
      <td className="pl-3 pr-1.5 py-3" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => toggleSelect(tx.id)}
          aria-label={`Select ${tx.name}`}
          className="h-4 w-4"
        />
      </td>
      <td className="px-3 sm:px-3.5 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
        {formatDateForDisplay(tx.date, dateDisplayFormat)}
      </td>
      <td className="px-3 sm:px-3.5 py-3 font-medium text-foreground max-w-[240px] md:max-w-xs lg:max-w-sm xl:max-w-md">
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-semibold truncate" title={tx.name}>{tx.name}</span>
          {tx.notes && <span className="text-xs text-muted-foreground truncate" title={tx.notes}>{tx.notes}</span>}
        </div>
      </td>
      <td className="px-3 sm:px-3.5 py-3 text-muted-foreground text-sm max-w-[160px]">
        <div className="flex flex-col min-w-0">
          <span className="truncate" title={translateCategory(tx.category, appLanguage)}>
            {translateCategory(tx.category, appLanguage)}
            {tx.subCategory && <span className="text-[11px] text-primary ml-1 font-medium">› {tx.subCategory}</span>}
          </span>
          {tx.splits && tx.splits.length > 0 && (
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
              Split ({tx.splits.length} items)
            </span>
          )}
          {tx.source && (
            <span className="text-[11px] text-muted-foreground/75 truncate" title={tx.source}>{tx.source}</span>
          )}
        </div>
      </td>
      <td className="px-3 sm:px-3.5 py-3 text-center">
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase ${
            tx.type === "income"
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400"
              : "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400"
          }`}
        >
          {tx.type === "income"
            ? t("transactions.income", appLanguage)
            : tx.type === "expense"
            ? t("transactions.expense", appLanguage)
            : tx.type === "transfer"
            ? t("transactions.transfer", appLanguage)
            : tx.type === "advance"
            ? t("transactions.advance", appLanguage)
            : t("transactions.reimbursement", appLanguage)}
        </span>
      </td>
      <td className="px-3 sm:px-3.5 py-3 text-center">
        <VatColumnBadge t={tx} vatRate={vatRate} isDesktop currency={currency} />
      </td>
      {showVatAmount && (
        <>
          <td className="px-3 sm:px-3.5 py-3 text-right font-mono text-xs font-semibold whitespace-nowrap">
            {details.hasVat ? (
              details.vatAmount < 0 ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{formatMoney(Math.abs(details.vatAmount), currency)}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  +{formatMoney(details.vatAmount, currency)}
                </span>
              )
            ) : (
              <span className="text-muted-foreground/40">—</span>
            )}
          </td>
          <td className="px-3 sm:px-3.5 py-3 text-right font-mono text-xs font-semibold whitespace-nowrap">
            {vatRemitted > 0 ? (
              <span className="text-rose-600 dark:text-rose-400">
                −{formatMoney(vatRemitted, currency)}
              </span>
            ) : details.hasVat ? (
              <span className="text-muted-foreground font-medium">0</span>
            ) : (
              <span className="text-muted-foreground/40">—</span>
            )}
          </td>
        </>
      )}
      <td className={`px-3 sm:px-3.5 py-3 text-right font-mono font-bold text-sm whitespace-nowrap ${
        tx.type === "income" ? "text-emerald-600 dark:text-emerald-500" : "text-red-600 dark:text-red-500"
      }`}>
        {tx.type === "income" ? "+" : "−"}{formatMoney(tx.amount, currency)}
      </td>
      <td className="px-3 sm:px-3.5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg"
              aria-label="Actions menu"
              title="Actions"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {onRowClick && details.hasVat && (
              <DropdownMenuItem
                onClick={() => onRowClick(tx)}
                className="cursor-pointer gap-2 font-medium text-emerald-600 dark:text-emerald-400"
              >
                <Receipt className="h-4 w-4 shrink-0" />
                <span>VAT Details</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onClick={() => openEdit(tx)}
              className="cursor-pointer gap-2 font-medium"
            >
              <Pencil className="h-4 w-4 shrink-0" />
              <span>{t("actions.edit", appLanguage)}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setDeleteTarget(tx)}
              className="cursor-pointer gap-2 font-medium text-destructive focus:text-destructive"
            >
              <Trash2 className="h-4 w-4 shrink-0 text-destructive" />
              <span>{t("actions.delete", appLanguage)}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
});

const MobileRow = React.memo(({ t, isSelected, hasSelectedIds, currency, vatRate, dateDisplayFormat, showVatAmount, isVatMode, swipedId, setSwipedId, openView, openEdit, toggleSelect, setDeleteTarget, onRowClick, appLanguage }: any) => {
  const details = getVatDetails(t.amount, t.vat, vatRate);
  const [translateX, setTranslateX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const currentXRef = useRef(0);

  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const longPressFiredRef = useRef(false);
  const swipeDirectionRef = useRef<"horizontal" | "vertical" | null>(null);

  useEffect(() => {
    if ((swipedId !== t.id || hasSelectedIds || isSelected) && translateX !== 0) {
      setTranslateX(0);
      currentXRef.current = 0;
      if (cardRef.current) {
        cardRef.current.style.transform = "";
      }
    }
  }, [swipedId, t.id, translateX, hasSelectedIds, isSelected]);

  const clearTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (hasSelectedIds || isSelected) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    currentXRef.current = translateX;
    longPressFiredRef.current = false;
    swipeDirectionRef.current = null;
    setIsSwiping(false);

    clearTimer();
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      haptic("light");
      toggleSelect(t.id);
    }, 550);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (hasSelectedIds || isSelected) return;
    if (!touchStartRef.current) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;

    if (!swipeDirectionRef.current) {
      if (Math.abs(deltaX) > 16 || Math.abs(deltaY) > 16) {
        swipeDirectionRef.current = Math.abs(deltaX) > Math.abs(deltaY) * 1.5 ? "horizontal" : "vertical";
      }
    }

    if (Math.abs(deltaX) > 12 || Math.abs(deltaY) > 12) {
      clearTimer();
    }

    if (swipeDirectionRef.current === "horizontal") {
      if (swipedId !== t.id) {
        setSwipedId(t.id);
      }
      if (!isSwiping) setIsSwiping(true);
      const snapWidth = isVatMode ? -96 : -120;
      const initialOffset = translateX < -40 ? snapWidth : 0;
      const nextX = Math.min(0, Math.max(isVatMode ? -105 : -130, initialOffset + deltaX));
      currentXRef.current = nextX;
      // Direct hardware-accelerated transform without React reconciliation per frame
      if (cardRef.current) {
        cardRef.current.style.transform = `translateX(${nextX}px)`;
      }
    }
  };

  const handleTouchEnd = () => {
    clearTimer();

    if (swipeDirectionRef.current === "horizontal") {
      const snapWidth = isVatMode ? -96 : -120;
      const threshold = isVatMode ? -35 : -50;
      if (currentXRef.current < threshold) {
        setTranslateX(snapWidth);
        currentXRef.current = snapWidth;
        if (cardRef.current) {
          cardRef.current.style.transform = `translateX(${snapWidth}px)`;
        }
        setSwipedId(t.id);
      } else {
        setTranslateX(0);
        currentXRef.current = 0;
        if (cardRef.current) {
          cardRef.current.style.transform = "";
        }
        if (swipedId === t.id) {
          setSwipedId(null);
        }
      }
    }

    touchStartRef.current = null;
    swipeDirectionRef.current = null;
    setIsSwiping(false);
  };

  const handleRowClick = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }

    if (hasSelectedIds) {
      setTranslateX(0);
      setSwipedId(null);
      toggleSelect(t.id);
      return;
    }

    if (swipedId !== null || translateX < -10) {
      setTranslateX(0);
      setSwipedId(null);
      return;
    }

    if (isVatMode && onRowClick) {
      onRowClick(t);
      return;
    }

    openView(t);
  };

  return (
    <div className="relative w-full overflow-hidden rounded-2xl">
      {/* ── Revealed Action Buttons on the Right (hidden during selection mode or when not swiped) ── */}
      {!hasSelectedIds && !isSelected && (
        <div
          className={`absolute right-0 top-0 bottom-0 flex items-center justify-end z-0 rounded-2xl overflow-hidden transition-opacity duration-150 ${
            translateX < -8 ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTranslateX(0);
              setSwipedId(null);
              openEdit(t);
            }}
            className="h-full w-14 bg-muted border-l border-border text-foreground font-semibold text-xs flex flex-col items-center justify-center gap-1 active:bg-muted/80 transition-colors"
            aria-label="Edit"
          >
            <Pencil className="h-4 w-4" />
            <span className="text-[10px]">Edit</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTranslateX(0);
              setSwipedId(null);
              setDeleteTarget(t);
            }}
            className="h-full w-14 bg-red-600 text-white font-semibold text-xs flex flex-col items-center justify-center gap-1 active:bg-red-700 transition-colors"
            aria-label="Delete"
          >
            <Trash2 className="h-4 w-4" />
            <span className="text-[10px]">Delete</span>
          </button>
        </div>
      )}

      {/* ── Sliding Front Card ── */}
      <Card
        ref={cardRef}
        className={`relative z-10 w-full overflow-hidden cursor-pointer select-none border ${
          isSwiping ? "" : "transition-transform duration-200 ease-out"
        } ${
          isSelected
            ? "border-primary/50 bg-primary/5 shadow-sm"
            : "border-border/60 bg-card active:bg-muted"
        }`}
        style={{ transform: translateX ? `translateX(${translateX}px)` : undefined }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={handleRowClick}
      >
        <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-1">
          {(hasSelectedIds || isSelected) && (
            <div
              className="shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                toggleSelect(t.id);
              }}
            >
              <Checkbox
                checked={isSelected}
                onCheckedChange={() => toggleSelect(t.id)}
                aria-label={`Select ${t.name}`}
                className="h-5 w-5 border-2"
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-foreground">{t.name}</div>
          </div>
          <div
            className={`shrink-0 text-right font-mono font-bold text-sm ${
              t.type === "income" ? "text-emerald-600 dark:text-emerald-500" : "text-red-600 dark:text-red-500"
            }`}
          >
            {t.type === "income" ? "+" : "−"}{formatMoney(t.amount, currency)}
          </div>
        </div>

        <div className="flex items-center gap-2 px-3.5 pb-3">
          {(hasSelectedIds || isSelected) && <div className="w-5 shrink-0" />}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground truncate">
              {formatDateForDisplay(t.date, dateDisplayFormat)} &bull; {translateCategory(t.category, appLanguage)}
              {t.subCategory && <span className="text-primary font-medium"> › {t.subCategory}</span>}
              {t.splits && t.splits.length > 0 && <span className="text-amber-600 dark:text-amber-400 font-semibold ml-1">&bull; Split ({t.splits.length})</span>}
            </div>
            {t.notes && <div className="text-[11px] text-muted-foreground truncate mt-0.5">{t.notes}</div>}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <VatColumnBadge t={t} vatRate={vatRate} currency={currency} />
            {showVatAmount && details.hasVat && (
              <div className="flex flex-col items-end">
                <span className={`text-[11px] font-mono font-semibold ml-1 ${
                  t.type === "income" || details.vatMode !== "add" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                }`}>
                  VAT: {
                    t.type === "income"
                      ? `+${formatMoney(details.vatAmount, currency)}`
                      : details.vatMode === "add"
                      ? "0"
                      : `+${formatMoney(details.vatAmount, currency)}`
                  }
                </span>
                {(t.vatAllocations?.reduce((a: number, x: any) => a + x.amount, 0) || 0) > 0 && (
                  <span className="text-[10px] font-mono font-semibold text-rose-600 dark:text-rose-400">
                    Paid: −{formatMoney(t.vatAllocations!.reduce((a: number, x: any) => a + x.amount, 0), currency)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
});

export function TransactionsTable({ rows, emptyMessage, emptyDescription, emptyIcon, onRowClick, onAddClick, showVatAmount, isVatMode }: {
  rows: Transaction[];
  emptyMessage?: string;
  emptyDescription?: string;
  emptyIcon?: any;
  onRowClick?: (t: Transaction) => void;
  onAddClick?: () => void;
  showVatAmount?: boolean;
  isVatMode?: boolean;
}) {
  const isMobile = useIsMobile();
  const currency = useBudget((s) => s.currency);
  const vatRate = useBudget((s) => s.vatRate);
  const dateDisplayFormat = useBudget((s) => s.dateDisplayFormat);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<Transaction | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  // Infinite scroll: start with one page, load more as user scrolls.
  const [limit, setLimit] = useState(PAGE_STEP);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const toggleSelectAllPage = useCallback((pageRows: Transaction[]) => {
    const pageIds = pageRows.map((r) => r.id);
    const allSelected = pageIds.every((id) => selectedIdSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => {
        const next = [...prev];
        pageIds.forEach((id) => {
          if (!next.includes(id)) next.push(id);
        });
        return next;
      });
    }
  }, [selectedIdSet]);

  const openEdit = useCallback((t: Transaction) => {
    setEditing(t);
    setOpen(true);
  }, []);

  const openView = useCallback((t: Transaction) => {
    if (onRowClick) {
      onRowClick(t);
    } else {
      setViewing(t);
      setViewOpen(true);
    }
  }, [onRowClick]);

  const setDeleteTargetCb = useCallback((t: Transaction | null) => setDeleteTarget(t), []);

  useEffect(() => {
    if (selectedIds.length > 0 && swipedId !== null) {
      setSwipedId(null);
    }
  }, [selectedIds.length, swipedId]);

  type SortField = "date" | "name" | "category" | "type" | "vat" | "amount";
  type SortOrder = "asc" | "desc";

  const [sortField, setSortField] = useState<SortField>("date");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  const handleSort = useCallback((field: SortField) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortOrder((prevOrder) => (prevOrder === "asc" ? "desc" : "asc"));
        return field;
      } else {
        setSortOrder(field === "date" || field === "amount" ? "desc" : "asc");
        return field;
      }
    });
  }, []);

  // Reset limit and clear selection whenever the rows list changes
  useEffect(() => {
    setLimit(PAGE_STEP);
    setSelectedIds([]);
  }, [rows]);

  const sorted = useMemo(() => {
    const list = [...rows];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === "date") {
        cmp = a.date.localeCompare(b.date);
      } else if (sortField === "name") {
        cmp = (a.name || "").localeCompare(b.name || "");
      } else if (sortField === "category") {
        cmp = (a.category || "").localeCompare(b.category || "");
      } else if (sortField === "type") {
        cmp = (a.type || "").localeCompare(b.type || "");
      } else if (sortField === "amount") {
        cmp = a.amount - b.amount;
      } else if (sortField === "vat") {
        const vA = getVatDetails(a.amount, a.vat, vatRate).vatAmount;
        const vB = getVatDetails(b.amount, b.vat, vatRate).vatAmount;
        cmp = vA - vB;
      }
      if (cmp === 0) {
        cmp = b.date.localeCompare(a.date);
      }
      return sortOrder === "asc" ? cmp : -cmp;
    });
    return list;
  }, [rows, sortField, sortOrder, vatRate]);

  // The slice rendered right now
  const paged = useMemo(() => sorted.slice(0, limit), [sorted, limit]);
  const hasMore = limit < sorted.length;

  // IntersectionObserver: extend the limit by PAGE_STEP when the sentinel enters
  // the viewport. This replaces pagination with a smooth infinite scroll.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setLimit((prev) => Math.min(prev + PAGE_STEP, sorted.length));
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, sorted.length]);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={emptyIcon ?? Receipt}
        title={emptyMessage ?? "No transactions recorded yet."}
        description={emptyDescription}
        action={onAddClick ? { label: "Add Transaction", onClick: onAddClick } : undefined}
      />
    );
  }

  return (
    <>
      {/* Desktop / tablet table */}
      {!isMobile && <div className="overflow-hidden w-full">
        <div className="overflow-x-auto w-full scroll-contain">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-muted/30 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60 select-none">
              <tr>
                <th className="pl-3 pr-1.5 py-3 w-9">
                  <Checkbox
                    checked={paged.length > 0 && paged.every((r) => selectedIdSet.has(r.id))}
                    onCheckedChange={() => toggleSelectAllPage(paged)}
                    aria-label="Select all visible"
                  />
                </th>
                <th className="px-3 sm:px-3.5 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort("date")}
                    className={`flex items-center gap-1.5 font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "date" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "date" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colDate", appLanguage)}</span>
                  </button>
                </th>
                <th className="px-3 sm:px-3.5 py-3 max-w-[240px] md:max-w-xs lg:max-w-sm xl:max-w-md">
                  <button
                    type="button"
                    onClick={() => handleSort("name")}
                    className={`flex items-center gap-1.5 font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "name" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "name" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colDescription", appLanguage)}</span>
                  </button>
                </th>
                <th className="px-3 sm:px-3.5 py-3 max-w-[160px]">
                  <button
                    type="button"
                    onClick={() => handleSort("category")}
                    className={`flex items-center gap-1.5 font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "category" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "category" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colCategory", appLanguage)}</span>
                  </button>
                </th>
                <th className="px-3 sm:px-3.5 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => handleSort("type")}
                    className={`flex items-center justify-center gap-1.5 w-full font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "type" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "type" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colType", appLanguage)}</span>
                  </button>
                </th>
                <th className="px-3 sm:px-3.5 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => handleSort("vat")}
                    className={`flex items-center justify-center gap-1.5 w-full font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "vat" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "vat" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colVat", appLanguage)}</span>
                  </button>
                </th>
                {showVatAmount && (
                  <>
                    <th className="px-3 sm:px-3.5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("vat")}
                        className={`flex items-center justify-end gap-1.5 w-full font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                          sortField === "vat" ? "text-foreground" : ""
                        }`}
                      >
                        {sortField === "vat" ? (
                          sortOrder === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                        )}
                        <span>{t("vat.incomeVat", appLanguage)}</span>
                      </button>
                    </th>
                    <th className="px-3 sm:px-3.5 py-3 text-right">
                      <span className="font-bold uppercase tracking-wider text-muted-foreground">
                        {t("vat.expenseVat", appLanguage)}
                      </span>
                    </th>
                  </>
                )}
                <th className="px-3 sm:px-3.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort("amount")}
                    className={`flex items-center justify-end gap-1.5 w-full font-bold uppercase tracking-wider hover:text-foreground transition-colors group cursor-pointer ${
                      sortField === "amount" ? "text-foreground" : ""
                    }`}
                  >
                    {sortField === "amount" ? (
                      sortOrder === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-primary shrink-0" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-primary shrink-0" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-muted-foreground/50 group-hover:text-foreground shrink-0 transition-opacity" />
                    )}
                    <span>{t("transactions.colAmount", appLanguage)}</span>
                  </button>
                </th>
                <th className="px-3 sm:px-3.5 py-3 text-right uppercase">{t("transactions.colActions", appLanguage)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 bg-card">
                {paged.map((t) => (
                <DesktopRow
                  key={t.id}
                  t={t}
                  isSelected={selectedIdSet.has(t.id)}
                  currency={currency}
                  vatRate={vatRate}
                  dateDisplayFormat={dateDisplayFormat}
                  showVatAmount={showVatAmount}
                  isVatMode={isVatMode}
                  onRowClick={onRowClick}
                  openView={openView}
                  openEdit={openEdit}
                  toggleSelect={toggleSelect}
                  setDeleteTarget={setDeleteTargetCb}
                  appLanguage={appLanguage}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* Infinite scroll info bar */}
        <div className="border-t border-border/60 bg-muted/10 px-5 py-3 flex items-center justify-between">
          <div className="text-[11px] font-medium text-muted-foreground">
            {selectedIds.length > 0 && (
              <span className="text-primary font-bold">{selectedIds.length} selected &bull;&nbsp;</span>
            )}
            Showing {paged.length} of {sorted.length} entries
          </div>
          {hasMore && (
            <div ref={sentinelRef} className="text-[11px] text-muted-foreground">
              Loading more…
            </div>
          )}
        </div>
      </div>}

      {/* Mobile list — infinite scroll */}
      {isMobile && <div className="grid gap-2 scroll-contain">
        {/* Mobile selection header */}
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-muted/40 border border-border/50 mb-1">
          <div className="flex items-center gap-2">
            <Checkbox
              checked={paged.length > 0 && paged.every((r) => selectedIdSet.has(r.id))}
              onCheckedChange={() => toggleSelectAllPage(paged)}
              aria-label="Select all visible"
              className="h-5 w-5"
            />
            <span className="text-xs font-bold text-foreground">
              {selectedIds.length > 0 ? `${selectedIds.length} selected` : "Select All"}
            </span>
          </div>
          {selectedIds.length > 0 && (
            <button
              onClick={() => setSelectedIds([])}
              className="text-xs text-muted-foreground underline font-medium"
            >
              Clear
            </button>
          )}
        </div>
        {paged.map((t) => (
          <MobileRow
            key={t.id}
            t={t}
            isSelected={selectedIdSet.has(t.id)}
            hasSelectedIds={selectedIds.length > 0}
            currency={currency}
            vatRate={vatRate}
            dateDisplayFormat={dateDisplayFormat}
            showVatAmount={showVatAmount}
            isVatMode={isVatMode}
            swipedId={swipedId}
            setSwipedId={setSwipedId}
            openView={openView}
            openEdit={openEdit}
            toggleSelect={toggleSelect}
            setDeleteTarget={setDeleteTargetCb}
            onRowClick={onRowClick}
            appLanguage={appLanguage}
          />
        ))}
        {/* Sentinel div — when it enters the viewport the observer loads more rows */}
        {hasMore && (
          <div ref={sentinelRef} className="py-4 text-center text-xs text-muted-foreground">
            Loading more transactions…
          </div>
        )}
        <div className="text-xs text-center text-muted-foreground pb-1">
          {paged.length} of {sorted.length} transactions
        </div>
      </div>}

      {/* ── Floating Bulk Action Bar (both desktop and mobile) ──
           Uses GPU-only transform+opacity animation — no layout properties are
           animated, so the WebView compositor handles it at 60 fps. */}
      {selectedIds.length > 0 && typeof document !== "undefined" && createPortal(
        <div
          className="fixed bottom-20 md:bottom-6 left-1/2 z-[9999] flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-primary text-primary-foreground shadow-2xl shadow-black/40 border border-primary/20"
          style={{
            transform: "translateX(-50%)",
            animation: "bulkBarSlideUp 0.22s cubic-bezier(0.34, 1.56, 0.64, 1) forwards",
          }}
        >
          <span className="text-xs font-bold opacity-80 mr-1 whitespace-nowrap">{selectedIds.length} selected</span>
          <div className="h-4 w-px bg-white/20" />
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-3 text-white hover:bg-white/15 text-xs font-semibold gap-1.5"
            onClick={() => setBulkEditOpen(true)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-3 text-red-400 hover:bg-red-500/20 hover:text-red-300 text-xs font-semibold gap-1.5"
            onClick={() => setBulkDeleteConfirmOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
          <div className="h-4 w-px bg-white/20" />
          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 text-white/60 hover:bg-white/15 hover:text-white"
            onClick={() => setSelectedIds([])}
            aria-label="Clear selection"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>,
        document.body
      )}

      <Suspense fallback={null}>
        {viewOpen && viewing && (
          <TransactionViewDialog
            open={viewOpen}
            onOpenChange={setViewOpen}
            transaction={viewing}
            onEdit={(t) => {
              setEditing(t);
              setOpen(true);
            }}
            onDelete={(t) => {
              setDeleteTarget(t);
            }}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        {open && (
          <TransactionDialog open={open} onOpenChange={setOpen} editing={editing} defaultType={editing?.type ?? "expense"} />
        )}
      </Suspense>

      {/* Single delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-foreground">"{deleteTarget?.name}"</span>?
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) budgetActions.deleteTransaction(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk delete confirmation */}
      <AlertDialog open={bulkDeleteConfirmOpen} onOpenChange={setBulkDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedIds.length} Transactions?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{" "}
              <span className="font-semibold text-foreground">{selectedIds.length} selected transactions</span>.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                budgetActions.bulkDeleteTransactions(selectedIds);
                setSelectedIds([]);
                setBulkDeleteConfirmOpen(false);
              }}
            >
              Delete All Selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk edit dialog — only mount when opened */}
      <Suspense fallback={null}>
        {bulkEditOpen && (
          <BulkEditDialog
            open={bulkEditOpen}
            onOpenChange={setBulkEditOpen}
            selectedIds={selectedIds}
            onSuccess={() => setSelectedIds([])}
          />
        )}
      </Suspense>
    </>
  );
}