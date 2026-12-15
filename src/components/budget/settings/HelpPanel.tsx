import { useState, memo } from "react";
import { Sparkles, TrendingDown, TrendingUp, ArrowDownRight, Wallet, BookOpen, HelpCircle, Settings as SettingsIcon, RefreshCw, Receipt, Scale, CheckCircle2, ShieldCheck, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useWorkspaces } from "@/lib/workspace-store";
import { useBudget } from "@/lib/budget-store";
import { t } from "@/lib/i18n";
import { useNavigate } from "@tanstack/react-router";
import { PaywallModal } from "../PaywallModal";
import { PrivacyPolicyDialog } from "../PrivacyPolicyDialog";
import { startFeatureTour, startSettingsTour } from "@/components/budget/FeatureTour";

export const HelpPanel = memo(function HelpPanel() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const navigate = useNavigate();
  const isPro = useWorkspaces((s) => s.isPro);
  const [isPaywallOpen, setIsPaywallOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Membership & Plan ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.membershipHeader", appLanguage)}</p>
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-500" />
              {isPro ? t("help.proActive", appLanguage) : t("help.proUpgrade", appLanguage)}
            </h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              {isPro ? t("help.proActiveDesc", appLanguage) : t("help.proUpgradeDesc", appLanguage)}
            </p>
          </div>
          {!isPro ? (
            <Button
              onClick={() => setIsPaywallOpen(true)}
              className="text-xs font-bold gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer shadow-sm"
            >
              <Sparkles className="h-4 w-4" /> {t("help.upgradeBtn", appLanguage)}
            </Button>
          ) : (
            <Badge className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 px-3 py-1 font-semibold text-xs shrink-0">
              {t("help.proBadge", appLanguage)}
            </Badge>
          )}
          <PaywallModal open={isPaywallOpen} onOpenChange={setIsPaywallOpen} />
        </div>
      </section>

      {/* ── Transaction Types Guide ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("settings.txGuideHeader", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3 overflow-hidden">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t("help.txGuideIntro", appLanguage)}
          </p>
          
          <div className="grid gap-2.5">
            <div className="rounded-xl border border-border/60 p-3 bg-muted/20">
              <h4 className="text-xs font-bold text-success mb-1 flex items-center gap-1.5"><TrendingDown className="h-4 w-4" /> 1. {t("nav.income", appLanguage)}</h4>
              <p className="text-[11px] text-muted-foreground">{t("help.incomeDesc", appLanguage)}</p>
              <div className="mt-1.5 text-[10px] bg-secondary px-2 py-0.5 rounded-md inline-block text-foreground font-medium">{t("help.incomeFooter", appLanguage)}</div>
            </div>
            
            <div className="rounded-xl border border-border/60 p-3 bg-muted/20">
              <h4 className="text-xs font-bold text-destructive mb-1 flex items-center gap-1.5"><TrendingUp className="h-4 w-4" /> 2. {t("nav.expenses", appLanguage)}</h4>
              <p className="text-[11px] text-muted-foreground">{t("help.expenseDesc", appLanguage)}</p>
              <div className="mt-1.5 text-[10px] bg-secondary px-2 py-0.5 rounded-md inline-block text-foreground font-medium">{t("help.expenseFooter", appLanguage)}</div>
            </div>

            <div className="rounded-xl border border-border/60 p-3 bg-muted/20">
              <h4 className="text-xs font-bold text-primary mb-1 flex items-center gap-1.5"><ArrowDownRight className="h-4 w-4" /> 3. {t("nav.transfers", appLanguage)}</h4>
              <p className="text-[11px] text-muted-foreground">{t("help.transferDesc", appLanguage)}</p>
              <div className="mt-1.5 text-[10px] bg-secondary px-2 py-0.5 rounded-md inline-block text-foreground font-medium">{t("help.transferFooter", appLanguage)}</div>
            </div>

            <div className="rounded-xl border border-border/60 border-l-4 border-l-amber-400 p-3 bg-muted/20">
              <h4 className="text-xs font-bold text-foreground mb-1 flex items-center gap-1.5">{t("help.advanceTitle", appLanguage)}</h4>
              <p className="text-[11px] text-muted-foreground">{t("help.advanceDesc", appLanguage)}</p>
              <div className="mt-1.5 text-[10px] bg-secondary px-2 py-0.5 rounded-md inline-block text-foreground font-medium">{t("help.advanceFooter", appLanguage)}</div>
            </div>

            <div className="rounded-xl border border-border/60 border-l-4 border-l-emerald-400 p-3 bg-muted/20">
              <h4 className="text-xs font-bold text-foreground mb-1 flex items-center gap-1.5">{t("help.reimbursementTitle", appLanguage)}</h4>
              <p className="text-[11px] text-muted-foreground">{t("help.reimbursementDesc", appLanguage)}</p>
              <div className="mt-1.5 text-[10px] bg-secondary px-2 py-0.5 rounded-md inline-block text-foreground font-medium">{t("help.reimbursementFooter", appLanguage)}</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Value Added Tax (VAT) Guide ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Value Added Tax (VAT) Guide
        </p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-3.5 overflow-hidden shadow-xs">
          <div className="flex items-center gap-2.5 pb-2 border-b border-border/40">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                How VAT Tracking Works
              </h3>
              <p className="text-xs text-muted-foreground">
                A simple, 3-step guide to sales tax, deductible expense credits, and monthly settlement.
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-border/60 p-3 bg-muted/20 space-y-1">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <span className="flex h-4 w-4 rounded-full bg-emerald-500/20 items-center justify-center text-[10px] font-extrabold">1</span>
                <span>Income VAT</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                VAT collected from clients on your sales. It is a tax liability you hold in trust for the revenue authority.
              </p>
            </div>

            <div className="rounded-xl border border-border/60 p-3 bg-muted/20 space-y-1">
              <div className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                <span className="flex h-4 w-4 rounded-full bg-blue-500/20 items-center justify-center text-[10px] font-extrabold">2</span>
                <span>Expense VAT</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                VAT paid on business purchases and receipts. It serves as an <strong>Input Tax Credit</strong> that directly reduces what you owe.
              </p>
            </div>

            <div className="rounded-xl border border-border/60 p-3 bg-muted/20 space-y-1">
              <div className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <span className="flex h-4 w-4 rounded-full bg-amber-500/20 items-center justify-center text-[10px] font-extrabold">3</span>
                <span>1-Tap Settlement</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Net Tax = Income VAT − Expense VAT. Settle your month in 1 click by tapping <strong>"Record VAT Payment"</strong> on the <span className="font-semibold text-foreground">/vat</span> page.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-secondary/40 p-2.5 text-[11px] text-muted-foreground flex items-center gap-2">
            <Scale className="h-3.5 w-3.5 text-primary shrink-0" />
            <span>
              <strong>Buying from foreign vendors (AWS, OpenAI, etc.)?</strong> Use the <strong>Self-Tax</strong> mode on the expense to self-account for VAT under reverse charge rules.
            </span>
          </div>
        </div>
      </section>

      {/* ── Cashfloat Formula ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("help.cashfloatTitle", appLanguage)}</p>
        <div className="rounded-2xl bg-[#0a2520] p-4 text-white space-y-2 overflow-hidden shadow-xs">
          <h3 className="text-xs font-bold flex items-center gap-2"><Wallet className="h-4 w-4 text-teal-400" /> {t("help.cashfloatDef", appLanguage)}</h3>
          <p className="text-xs text-white/80 leading-relaxed">
            {t("help.cashfloatDesc", appLanguage)}
          </p>
          <div className="text-[11px] font-mono bg-black/40 p-2.5 rounded-xl text-teal-300 overflow-x-auto">
            {t("help.cashfloatFormula", appLanguage)}
          </div>
        </div>
      </section>

      {/* ── Tutorials & Interactive Tours ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("help.toursTitle", appLanguage)}</p>
        <div className="space-y-3">
          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-indigo-500" /> {t("help.aiTutorialTitle", appLanguage)}
              </h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {t("help.aiTutorialDesc", appLanguage)}
              </p>
            </div>
            <Button
              onClick={() => navigate({ to: "/ai-tutorial" })}
              className="text-xs font-bold gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
            >
              <BookOpen className="h-4 w-4" /> {t("help.openAiTutorial", appLanguage)}
            </Button>
          </div>

          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" /> {t("help.interactiveToursTitle", appLanguage)}
              </h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {t("help.interactiveToursDesc", appLanguage)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                onClick={() => {
                  startFeatureTour();
                  navigate({ to: "/" });
                }}
                className="text-xs font-semibold gap-1.5 rounded-xl border-primary/30 hover:bg-primary/10"
              >
                <HelpCircle className="h-4 w-4 text-primary" /> {t("help.replayAppTour", appLanguage)}
              </Button>
              <Button
                onClick={() => {
                  startSettingsTour();
                }}
                className="text-xs font-semibold gap-1.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <SettingsIcon className="h-4 w-4" /> {t("help.tourSettings", appLanguage)}
              </Button>
            </div>
          </div>

          {typeof window !== "undefined" && (window as any).electronAPI?.isElectron && (
            <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-sky-500" /> {t("help.desktopUpdatesTitle", appLanguage)}
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {t("help.desktopUpdatesDesc", appLanguage)}
                </p>
              </div>
              <Button
                onClick={async () => {
                  if ((window as any).electronAPI?.checkForUpdates) {
                    const res = await (window as any).electronAPI.checkForUpdates();
                    if (res?.error) {
                      console.error(res.error);
                    }
                  }
                }}
                className="text-xs font-semibold gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white shrink-0 cursor-pointer"
              >
                {t("help.checkForUpdates", appLanguage)}
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* ── Privacy & Policy ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Privacy & Compliance</p>
        <div className="rounded-2xl border border-border/70 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Privacy Policy & Data Safety
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                100% Local-First. Zero tracking, zero ad networks, and encrypted storage.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={() => setIsPrivacyOpen(true)}
            className="text-xs font-semibold gap-1.5 rounded-xl border-border/80 hover:bg-muted/60 shrink-0 cursor-pointer"
          >
            <FileText className="h-4 w-4 text-primary" /> View Privacy Policy
          </Button>
        </div>
        <PrivacyPolicyDialog open={isPrivacyOpen} onOpenChange={setIsPrivacyOpen} />
      </section>
    </div>
  );
});

