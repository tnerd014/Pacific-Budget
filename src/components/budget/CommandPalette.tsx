import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  Receipt,
  FileText,
  Car,
  Settings,
  Plus,
  FileUp,
  CloudUpload,
  Sun,
  Moon,
  ArrowRight,
  Wallet,
  HandCoins,
  ArrowRightLeft,
} from "lucide-react";
import { useBudget, budgetActions, getBudgetState, formatMoney } from "@/lib/budget-store";
import { useSearchStore } from "@/lib/search-store";
import { getAccessToken, uploadBudgetFile } from "@/lib/google-drive";
import { t, translateCategory } from "@/lib/i18n";

interface PaletteItem {
  id: string;
  group: "actions" | "transactions" | "navigation";
  label: string;
  sublabel?: string;
  icon: any;
  shortcut?: string;
  badge?: string;
  badgeType?: "income" | "expense";
  action: () => void;
}

export function CommandPalette(props: {
  onOpenAddTx?: () => void;
  onOpenImport?: () => void;
}) {
  const open = useSearchStore((s) => s.open);
  if (!open) return null;
  return <CommandPaletteInner {...props} />;
}

function CommandPaletteInner({
  onOpenAddTx,
  onOpenImport,
}: {
  onOpenAddTx?: () => void;
  onOpenImport?: () => void;
}) {
  const navigate = useNavigate();
  const transactions = useBudget((s) => s.transactions) || [];
  const currency = useBudget((s) => s.currency);
  const cloud = useBudget((s) => s.cloud);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");

  const query = useSearchStore((s) => s.query);
  const open = useSearchStore((s) => s.open);
  const setOpen = useSearchStore((s) => s.setOpen);
  const selectedIndex = useSearchStore((s) => s.selectedIndex);
  const setSelectedIndex = useSearchStore((s) => s.setSelectedIndex);

  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !target.closest(".electron-titlebar")
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", handler);
    return () => window.removeEventListener("mousedown", handler);
  }, [open, setOpen]);

  // Quick action: Backup to Drive
  const handleQuickSync = async () => {
    setOpen(false);
    const fullState = getBudgetState();
    const baseClientId =
      (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string) ||
      (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) ||
      "";
    const clientId = baseClientId || fullState.cloud.googleClientId;
    if (!clientId) {
      window.dispatchEvent(new CustomEvent("open-settings"));
      return;
    }
    try {
      const token = await getAccessToken(clientId);
      const { exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
      const buf = await exportToXlsxBuffer(fullState);
      const fileId = await uploadBudgetFile(token, buf, fullState.cloud.driveFileId, clientId);
      const now = new Date().toISOString();
      budgetActions.setCloud({ driveFileId: fileId, lastSyncAt: now, driveModifiedAt: now });
    } catch (e) {
      console.error(e);
    }
  };

  const toggleTheme = () => {
    setOpen(false);
    const isDarkMode = document.documentElement.classList.toggle("dark");
    budgetActions.setTheme(isDarkMode ? "dark" : "light");
  };

  // Build items list
  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    // Actions
    items.push({
      id: "act-add-tx",
      group: "actions",
      label: t("transactions.addTransaction", appLanguage),
      icon: Plus,
      shortcut: "Ctrl + N",
      action: () => {
        setOpen(false);
        onOpenAddTx?.();
      },
    });
    items.push({
      id: "act-import",
      group: "actions",
      label: t("actions.import", appLanguage),
      icon: FileUp,
      shortcut: "Ctrl + I",
      action: () => {
        setOpen(false);
        onOpenImport?.();
      },
    });
    if (cloud.lastSyncAt) {
      items.push({
        id: "act-sync",
        group: "actions",
        label: "Back up to Google Drive",
        icon: CloudUpload,
        shortcut: "Ctrl + S",
        action: handleQuickSync,
      });
    }
    items.push({
      id: "act-theme",
      group: "actions",
      label: t("settings.tabDisplay", appLanguage),
      icon: document.documentElement.classList.contains("dark") ? Sun : Moon,
      shortcut: "Ctrl + T",
      action: toggleTheme,
    });
    items.push({
      id: "act-export-excel",
      group: "actions",
      label: "Export to Excel (.xlsx Workbook)",
      icon: FileText,
      action: () => {
        setOpen(false);
        window.dispatchEvent(new CustomEvent("pb-open-export-excel"));
      },
    });
    items.push({
      id: "act-updates",
      group: "actions",
      label: "Check for Software Updates",
      icon: CloudUpload,
      action: () => {
        setOpen(false);
        window.dispatchEvent(new CustomEvent("pb-open-update-dialog"));
      },
    });

    // Real Transactions (matching query)
    transactions.slice(0, 30).forEach((tx) => {
      items.push({
        id: `tx-${tx.id}`,
        group: "transactions",
        label: tx.name || "Untitled Transaction",
        sublabel: `${translateCategory(tx.category, appLanguage)} • ${tx.date} ${tx.notes ? `• ${tx.notes}` : tx.source ? `• ${tx.source}` : ""}`,
        icon: tx.type === "income" ? TrendingUp : TrendingDown,
        badge: `${tx.type === "income" ? "+" : "-"}${formatMoney(tx.amount, currency)}`,
        badgeType: tx.type === "income" ? "income" : "expense",
        action: () => {
          setOpen(false);
          navigate({ to: "/transactions" });
        },
      });
    });

    // Navigation Pages
    const pages = [
      { label: t("nav.dashboard", appLanguage), icon: LayoutDashboard, to: "/" },
      { label: "Financial Goals & Close", icon: Wallet, to: "/goals" },
      { label: t("nav.bills", appLanguage), icon: Wallet, to: "/bills" },
      { label: t("nav.income", appLanguage), icon: TrendingUp, to: "/income" },
      { label: t("nav.expenses", appLanguage), icon: TrendingDown, to: "/expenses" },
      { label: t("nav.advances", appLanguage), icon: HandCoins, to: "/advances" },
      { label: t("nav.transfers", appLanguage), icon: ArrowRightLeft, to: "/transfers" },
      { label: t("nav.transactions", appLanguage), icon: Receipt, to: "/transactions" },
      { label: t("nav.vat", appLanguage), icon: FileText, to: "/vat" },
      { label: t("nav.settings", appLanguage), icon: Settings, to: "/settings" },
    ];

    pages.forEach((p) => {
      items.push({
        id: `nav-${p.to}`,
        group: "navigation",
        label: p.label,
        icon: p.icon,
        action: () => {
          setOpen(false);
          navigate({ to: p.to });
        },
      });
    });

    return items;
  }, [transactions, currency, cloud, navigate, onOpenAddTx, onOpenImport, setOpen, appLanguage]);

  // Filter items by query
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel && item.sublabel.toLowerCase().includes(q)) ||
        (item.badge && item.badge.toLowerCase().includes(q))
    );
  }, [allItems, query]);

  // Listen for Enter execution event
  useEffect(() => {
    const handler = () => {
      if (filteredItems.length > 0) {
        const idx = Math.min(Math.max(0, selectedIndex), filteredItems.length - 1);
        filteredItems[idx].action();
      }
    };
    window.addEventListener("execute-search-selection", handler);
    return () => window.removeEventListener("execute-search-selection", handler);
  }, [filteredItems, selectedIndex]);

  if (!open) return null;

  const actionsGroup = filteredItems.filter((i) => i.group === "actions");
  const txGroup = filteredItems.filter((i) => i.group === "transactions");
  const navGroup = filteredItems.filter((i) => i.group === "navigation");

  let currentIndexCounter = 0;

  return (
    <div
      ref={containerRef}
      className="fixed top-10 left-1/2 -translate-x-1/2 z-[99999] w-[540px] max-w-[95vw] bg-popover border border-border/80 rounded-b-xl shadow-2xl overflow-hidden p-1.5 animate-in fade-in-0 slide-in-from-top-1 duration-150"
    >
      <div className="max-h-[380px] overflow-y-auto overflow-x-hidden space-y-2">
        {filteredItems.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted-foreground">
            No matching transactions or commands found.
          </div>
        ) : (
          <>
            {actionsGroup.length > 0 && (
              <div>
                <div className="px-3 py-1.5 text-[10px] font-bold text-muted-foreground/80 uppercase tracking-wider">
                  {t("actions.filter", appLanguage)}
                </div>
                <div className="space-y-0.5">
                  {actionsGroup.map((item) => {
                    const itemIdx = currentIndexCounter++;
                    const isSelected = itemIdx === selectedIndex;
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.id}
                        onClick={item.action}
                        onMouseEnter={() => setSelectedIndex(itemIdx)}
                        className={`flex items-center justify-between px-3 py-2 text-xs rounded-md cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-popover-foreground hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </div>
                        {item.shortcut && (
                          <kbd
                            className={`hidden sm:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono ${
                              isSelected
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : "bg-muted/60 border border-border/50 text-muted-foreground"
                            }`}
                          >
                            {item.shortcut}
                          </kbd>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {txGroup.length > 0 && (
              <div>
                <div className="px-3 py-1.5 text-[10px] font-bold text-muted-foreground/80 uppercase tracking-wider">
                  {t("nav.transactions", appLanguage)}
                </div>
                <div className="space-y-0.5">
                  {txGroup.map((item) => {
                    const itemIdx = currentIndexCounter++;
                    const isSelected = itemIdx === selectedIndex;
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.id}
                        onClick={item.action}
                        onMouseEnter={() => setSelectedIndex(itemIdx)}
                        className={`flex items-center justify-between px-3 py-2 text-xs rounded-md cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-popover-foreground hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : item.badgeType === "income"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{item.label}</p>
                            <p
                              className={`text-[10px] truncate ${
                                isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                              }`}
                            >
                              {item.sublabel}
                            </p>
                          </div>
                        </div>
                        <div
                          className={`font-semibold shrink-0 ml-3 text-xs ${
                            isSelected
                              ? "text-primary-foreground"
                              : item.badgeType === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-foreground"
                          }`}
                        >
                          {item.badge}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {navGroup.length > 0 && (
              <div>
                <div className="px-3 py-1.5 text-[10px] font-bold text-muted-foreground/80 uppercase tracking-wider">
                  {t("nav.dashboard", appLanguage)}
                </div>
                <div className="space-y-0.5">
                  {navGroup.map((item) => {
                    const itemIdx = currentIndexCounter++;
                    const isSelected = itemIdx === selectedIndex;
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.id}
                        onClick={item.action}
                        onMouseEnter={() => setSelectedIndex(itemIdx)}
                        className={`flex items-center justify-between px-3 py-2 text-xs rounded-md cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-popover-foreground hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0 opacity-80" />
                          <span>{item.label}</span>
                        </div>
                        <ArrowRight
                          className={`h-3.5 w-3.5 ${
                            isSelected ? "text-primary-foreground" : "text-muted-foreground opacity-50"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
