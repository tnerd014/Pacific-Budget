import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { budgetActions, useBudget } from "@/lib/budget-store";
import { DATE_DISPLAY_FORMAT_OPTIONS } from "@/lib/date-format";
import { CURATED_APP_THEMES, resolveAppTheme } from "@/lib/app-themes";
import { t } from "@/lib/i18n";

export function DisplayPanel() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const dateDisplayFormat = useBudget((s) => s.dateDisplayFormat);
  const theme = useBudget((s) => s.theme);
  const colorTheme = useBudget((s) => s.colorTheme ?? "ocean");
  const hapticFeedback = useBudget((s) => s.hapticFeedback);
  const dashboardFocusMode = useBudget((s) => s.dashboardFocusMode ?? false);
  const dashboardPinnedWidgets = useBudget((s) => s.dashboardPinnedWidgets ?? ["cashfloat", "statCards", "topTransactions"]);
  const [themeFilter, setThemeFilter] = useState<"all" | "fintech" | "editorial">("all");
  const activeResolvedTheme = resolveAppTheme(colorTheme);
  const filteredThemes =
    themeFilter === "all"
      ? CURATED_APP_THEMES
      : CURATED_APP_THEMES.filter((th) => th.category === themeFilter || th.category === "default");

  const COLOR_THEMES = [
    {
      id: "ocean",
      label: t("theme.ocean", appLanguage),
      description: t("theme.oceanDesc", appLanguage),
      light: { bg: "#f3fafa", primary: "#2d756b", ring: "#b2d8d4" },
      dark:  { bg: "#0e2420", primary: "#5fc9ba", ring: "#1d4a44" },
    },
    {
      id: "crimson",
      label: t("theme.crimson", appLanguage),
      description: t("theme.crimsonDesc", appLanguage),
      light: { bg: "#fff5f5", primary: "#c0392b", ring: "#f5c2be" },
      dark:  { bg: "#200d0d", primary: "#e87a70", ring: "#4a1a18" },
    },
    {
      id: "amber",
      label: t("theme.amber", appLanguage),
      description: t("theme.amberDesc", appLanguage),
      light: { bg: "#fffcf0", primary: "#b7801e", ring: "#f5dfa0" },
      dark:  { bg: "#1a1200", primary: "#e6b84a", ring: "#3a2a00" },
    },
    {
      id: "violet",
      label: t("theme.violet", appLanguage),
      description: t("theme.violetDesc", appLanguage),
      light: { bg: "#f7f4ff", primary: "#6633cc", ring: "#d4c5f9" },
      dark:  { bg: "#100a1e", primary: "#a07cf0", ring: "#2d1a55" },
    },
    {
      id: "rose",
      label: t("theme.rose", appLanguage),
      description: t("theme.roseDesc", appLanguage),
      light: { bg: "#fff4f7", primary: "#b5335e", ring: "#f5bfd3" },
      dark:  { bg: "#1a0810", primary: "#e870a0", ring: "#4a1028" },
    },
    {
      id: "emerald",
      label: t("theme.emerald", appLanguage),
      description: t("theme.emeraldDesc", appLanguage),
      light: { bg: "#f3fbf6", primary: "#1d7a4a", ring: "#a8e6c4" },
      dark:  { bg: "#081810", primary: "#52c88a", ring: "#0d3a22" },
    },
    {
      id: "indigo",
      label: t("theme.indigo", appLanguage),
      description: t("theme.indigoDesc", appLanguage),
      light: { bg: "#f2f4ff", primary: "#3a44c4", ring: "#b8c0f9" },
      dark:  { bg: "#090c1e", primary: "#7080e8", ring: "#1a2055" },
    },
    {
      id: "slate",
      label: t("theme.slate", appLanguage),
      description: t("theme.slateDesc", appLanguage),
      light: { bg: "#f5f6f8", primary: "#374151", ring: "#c0c8d8" },
      dark:  { bg: "#0d0f14", primary: "#9aabbd", ring: "#1e2535" },
    },
  ];

  const MODES = [
    { id: "light" as const, label: t("settings.modeLight", appLanguage), icon: "☀️" },
    { id: "dark"  as const, label: t("settings.modeDark", appLanguage),  icon: "🌙" },
    { id: "system" as const, label: t("settings.modeSystem", appLanguage), icon: "📱" },
  ];

  const isDarkMode =
    theme === "dark" ||
    (theme === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Appearance Mode ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.tabDisplay", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 overflow-hidden">
          <div className="grid grid-cols-3 gap-2.5">
            {MODES.map(({ id, label, icon }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  id={`theme-mode-${id}`}
                  onClick={() => budgetActions.setTheme(id)}
                  className={`
                    flex flex-col items-center gap-1.5 rounded-xl border-2 py-3 px-2 text-xs font-medium
                    transition-all duration-150
                    ${active
                      ? "border-primary bg-primary/10 text-primary shadow-sm"
                      : "border-border/40 bg-background hover:border-primary/40 hover:bg-muted/40 text-muted-foreground"
                    }
                  `}
                >
                  <span className="text-xl leading-none">{icon}</span>
                  <span>{label}</span>
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  )}
                </button>
              );
            })}
          </div>
          {theme === "system" && !hideSettingsDescriptions && (
            <p className="text-[10px] text-muted-foreground mt-3 text-center">
              Currently following your {isDarkMode ? "dark" : "light"} system preference.
            </p>
          )}
        </div>
      </section>

      {/* ── Curated Fintech & Editorial Theme Gallery (Payroll Pro Signature) ── */}
      <section>
        <div className="flex items-center justify-between px-1 pb-2 gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Curated App Themes ({CURATED_APP_THEMES.length})
          </p>
          <div className="flex items-center gap-1 bg-muted/50 p-0.5 rounded-lg text-[10px] font-semibold">
            {(["all", "fintech", "editorial"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setThemeFilter(cat)}
                className={`px-2 py-0.5 rounded-md capitalize cursor-pointer transition-all ${
                  themeFilter === cat ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-4 overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredThemes.map((th) => {
              const active = activeResolvedTheme.id === th.id;
              const p = isDarkMode ? th.dark : th.light;
              return (
                <button
                  key={th.id}
                  id={`color-theme-${th.id}`}
                  type="button"
                  onClick={() => budgetActions.setColorTheme(th.id as any)}
                  className={`group relative flex flex-col rounded-2xl border-2 p-2.5 text-left transition-all duration-150 cursor-pointer ${
                    active
                      ? "border-primary ring-2 ring-primary/20 shadow-md"
                      : "border-border/50 hover:border-primary/40 hover:shadow-sm"
                  }`}
                  style={{ background: p.cardBg }}
                >
                  {/* Mini Live App Shell Preview */}
                  <div
                    className="w-full h-16 rounded-xl overflow-hidden border flex mb-2.5"
                    style={{ background: p.shellBg, borderColor: p.cardBorder }}
                  >
                    {/* Mini Sidebar */}
                    <div
                      className="w-6 h-full flex flex-col items-center gap-1 py-2 shrink-0"
                      style={{ background: p.sidebarBg }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.primary }} />
                      <span className="w-2.5 h-1 rounded-full opacity-50" style={{ background: p.sidebarFg }} />
                      <span className="w-2.5 h-1 rounded-full opacity-30" style={{ background: p.sidebarFg }} />
                    </div>
                    {/* Mini Main Canvas */}
                    <div className="flex-1 p-1.5 flex flex-col justify-between">
                      <div
                        className="h-6 rounded-md px-1.5 flex items-center justify-between"
                        style={{ background: p.heroBg }}
                      >
                        <span className="w-8 h-1.5 rounded-full bg-white/80" />
                        <span className="w-3 h-1.5 rounded-full" style={{ background: p.heroAccent }} />
                      </div>
                      <div className="flex gap-1.5">
                        <div className="flex-1 h-4 rounded border" style={{ background: p.cardBg, borderColor: p.cardBorder }} />
                        <div className="flex-1 h-4 rounded border" style={{ background: p.cardBg, borderColor: p.cardBorder }} />
                      </div>
                    </div>
                  </div>

                  {/* Theme Meta + Swatches */}
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight truncate" style={{ color: p.fg }}>
                        {th.name}
                      </p>
                      <p className="text-[10px] leading-tight mt-0.5 truncate" style={{ color: p.mutedFg }}>
                        {th.tag}
                      </p>
                    </div>
                    <div className="flex items-center -space-x-1 shrink-0">
                      {th.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-xs"
                          style={{ background: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Display Preferences ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.displayPreferences", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.hideHeadings", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.hideHeadingsDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch
              checked={hidePageHeadings}
              onCheckedChange={(v) => budgetActions.setHidePageHeadings(v)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.hideDescriptions", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.hideDescriptionsDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch
              checked={hideSettingsDescriptions}
              onCheckedChange={(v) => budgetActions.setHideSettingsDescriptions(v)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3 md:hidden">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.hapticFeedback", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.hapticFeedbackDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch
              checked={hapticFeedback}
              onCheckedChange={(v) => budgetActions.setHapticFeedback(v)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">{t("settings.dateFormat", appLanguage)}</Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.dateFormatDesc", appLanguage)}
                </p>
              )}
            </div>
            <div className="w-[48%] max-w-[200px]">
              <Select value={dateDisplayFormat} onValueChange={(value) => budgetActions.setDateDisplayFormat(value as typeof dateDisplayFormat)}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Select format" />
                </SelectTrigger>
                <SelectContent>
                  {DATE_DISPLAY_FORMAT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </section>

      {/* ── Dashboard Customization & Focus Mode ── */}
      <section>
        <div className="flex items-center justify-between px-1 pb-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("settings.dashboardCustomization", appLanguage) || "Dashboard Customization"}
          </p>
          {dashboardFocusMode && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/20">
              Focus Mode Active
            </span>
          )}
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <span>{t("settings.focusMode", appLanguage) || "Dashboard Focus Mode"}</span>
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.focusModeDesc", appLanguage) ||
                    "Pin your top essential widgets at the top of your dashboard. Secondary analytics are neatly collapsed to save vertical scrolling."}
                </p>
              )}
            </div>
            <Switch
              checked={dashboardFocusMode}
              onCheckedChange={(v) => budgetActions.setDashboardFocusMode(v)}
            />
          </div>

          {dashboardFocusMode && (
            <div className="pt-3 border-t border-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Pinned Widgets ({dashboardPinnedWidgets.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() => budgetActions.setDashboardPinnedWidgets(["cashfloat", "statCards", "topTransactions"])}
                  className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                >
                  Reset to Top 3 Essentials
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { id: "cashfloat", label: "Cashfloat & Filters", desc: "Current balance & period filters" },
                  { id: "statCards", label: "Income & Expense Summaries", desc: "Monthly & annual stat totals" },
                  { id: "topTransactions", label: "Top 5 Transactions", desc: "Largest expenses & income list" },
                  { id: "cashflow", label: "Cashflow Bar Chart", desc: "Monthly / daily cash movement" },
                  { id: "categoryBars", label: "Category Bar Charts", desc: "Spending breakdown rankings" },
                  { id: "categoryPie", label: "Category Donut Breakdown", desc: "Proportional donut chart" },
                  { id: "budgetVariance", label: "Budget vs Actual Variance", desc: "Target budget performance" },
                  { id: "netCashflow", label: "Net Cashflow Trend", desc: "Savings curve across the year" },
                  { id: "vatAnalysis", label: "VAT Analysis & Settlement", desc: "Tax liability and payments" },
                  { id: "budgetTables", label: "Detailed Budget Tables", desc: "Tabbed monthly variances" },
                ].map((widget) => {
                  const isPinned = dashboardPinnedWidgets.includes(widget.id);
                  return (
                    <button
                      key={widget.id}
                      type="button"
                      onClick={() => {
                        if (isPinned) {
                          if (dashboardPinnedWidgets.length <= 1) return; // keep at least 1
                          budgetActions.setDashboardPinnedWidgets(dashboardPinnedWidgets.filter((id) => id !== widget.id));
                        } else {
                          budgetActions.setDashboardPinnedWidgets([...dashboardPinnedWidgets, widget.id]);
                        }
                      }}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isPinned
                          ? "bg-primary/10 border-primary/40 text-foreground"
                          : "bg-muted/20 border-border/60 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                      }`}
                    >
                      <div className={`h-4 w-4 rounded-md flex items-center justify-center shrink-0 mt-0.5 border ${
                        isPinned ? "bg-primary text-primary-foreground border-primary" : "border-muted-foreground/40 bg-background"
                      }`}>
                        {isPinned && <span className="text-[10px] leading-none font-bold">✓</span>}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold leading-tight text-foreground truncate">{widget.label}</p>
                        <p className="text-[10px] text-muted-foreground leading-tight mt-0.5 truncate">{widget.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
