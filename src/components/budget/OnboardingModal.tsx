import { useState, useEffect, useCallback } from "react";
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  User,
  Briefcase,
  Wallet,
  Zap,
  X,
} from "lucide-react";
import { budgetActions, formatMoney, useBudget } from "@/lib/budget-store";
import { toast } from "sonner";

const STORAGE_KEY = "pb_onboarding_seen";
const CURRENCY_OPTIONS = [
  { symbol: "₦", label: "NGN (₦)" },
  { symbol: "$", label: "USD ($)" },
  { symbol: "€", label: "EUR (€)" },
  { symbol: "£", label: "GBP (£)" },
  { symbol: "₵", label: "GHS (₵)" },
  { symbol: "KSh", label: "KES (KSh)" },
  { symbol: "R", label: "ZAR (R)" },
  { symbol: "₹", label: "INR (₹)" },
];

export function OnboardingModal() {
  const [open, setOpen] = useState(false);
  const currentCurrency = useBudget((s) => s.currency);
  const currentExpenseBudget = useBudget((s) => s.monthlyExpenseBudget);
  const currentIncomeBudget = useBudget((s) => s.monthlyIncomeBudget);

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"personal" | "business">("personal");
  const [currency, setCurrency] = useState(currentCurrency || "₦");
  const [monthlyBudget, setMonthlyBudget] = useState(
    currentExpenseBudget > 0 ? String(currentExpenseBudget) : "150000"
  );
  const [firstAmount, setFirstAmount] = useState("");
  const [firstCategory, setFirstCategory] = useState("Dining & Coffee");

  useEffect(() => {
    const seen = localStorage.getItem(STORAGE_KEY);
    if (!seen) setOpen(true);
  }, []);

  const finish = useCallback(
    (logFirstTx: boolean) => {
      localStorage.setItem(STORAGE_KEY, "1");
      localStorage.setItem("pb_workspace_mode", mode);

      budgetActions.setCurrency(currency);
      const parsedBudget = parseFloat(monthlyBudget);
      if (!isNaN(parsedBudget) && parsedBudget > 0) {
        budgetActions.setMonthlyExpenseBudget(parsedBudget);
        if (currentIncomeBudget <= 0) {
          budgetActions.setMonthlyIncomeBudget(Math.round(parsedBudget * 1.4));
        }
      }

      if (mode === "personal") {
        budgetActions.setDashboardFocusMode(true);
        budgetActions.setDashboardPinnedWidgets([
          "cashfloat",
          "statCards",
          "topTransactions",
          "cashflow",
          "categoryPie",
        ]);
      }

      if (logFirstTx) {
        const amt = parseFloat(firstAmount);
        if (!isNaN(amt) && amt > 0) {
          budgetActions.addTransaction({
            type: "expense",
            date: new Date().toISOString().slice(0, 10),
            name: firstCategory,
            category: firstCategory,
            amount: amt,
            notes: "First logged expense",
          });
          toast.success(`Logged ${formatMoney(amt, currency)} · ${firstCategory}`);
        }
      }

      setOpen(false);
    },
    [mode, currency, monthlyBudget, currentIncomeBudget, firstAmount, firstCategory]
  );

  const skip = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
  }, []);

  if (!open) return null;

  const quickCategories = ["Dining & Coffee", "Groceries", "Transport", "Bills & Utilities", "Shopping"];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/90 backdrop-blur-md p-4 select-none">
      <div className="w-full max-w-lg rounded-3xl border border-border/80 bg-card shadow-2xl overflow-hidden flex flex-col">
        {/* Top bar with step indicator & Skip button (always visible on mobile & desktop) */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-border/50">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                Quick Setup · Step {step + 1} of 3
              </p>
              <p className="text-[11px] text-muted-foreground">Takes less than 30 seconds</p>
            </div>
          </div>
          <button
            type="button"
            onClick={skip}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            Skip <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Step progress bar */}
        <div className="h-1 w-full bg-muted">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${((step + 1) / 3) * 100}%` }}
          />
        </div>

        {/* Step Content */}
        <div className="p-6 space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-foreground">
                  How will you use Pacific Budget?
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  We'll tailor your dashboard to keep things calm and clutter-free.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode("personal")}
                  className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    mode === "personal"
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-muted/20 hover:border-primary/40"
                  }`}
                >
                  <User className="h-6 w-6 text-primary mb-2" />
                  <p className="font-bold text-sm text-foreground">Personal & Daily</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Fast expense logging, Safe to Spend Today, savings goals. Hides VAT clutter.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMode("business")}
                  className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    mode === "business"
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-muted/20 hover:border-primary/40"
                  }`}
                >
                  <Briefcase className="h-6 w-6 text-primary mb-2" />
                  <p className="font-bold text-sm text-foreground">Business & Ledger</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Full accounting suite with VAT reconciliation, advances, and full analytics.
                  </p>
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-primary" /> Currency & Monthly Target
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  This immediately unlocks your daily <strong>Safe to Spend Today</strong> guide.
                </p>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Currency
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {CURRENCY_OPTIONS.map((c) => (
                    <button
                      key={c.symbol}
                      type="button"
                      onClick={() => setCurrency(c.symbol)}
                      className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        currency === c.symbol
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border/60 bg-muted/30 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Monthly Spending Budget ({currency})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  placeholder="150000"
                  className="w-full h-12 rounded-2xl bg-muted/50 border border-border/70 px-4 text-lg font-bold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                  <Zap className="h-5 w-5 text-primary" /> Log your first expense (optional)
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Try how fast logging feels — just an amount and 1 tap.
                </p>
              </div>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-muted-foreground">
                  {currency}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  autoFocus
                  value={firstAmount}
                  onChange={(e) => setFirstAmount(e.target.value)}
                  placeholder="2500"
                  className="w-full h-14 rounded-2xl bg-muted/50 border border-border/70 pl-12 pr-4 text-2xl font-extrabold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {quickCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFirstCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                      firstCategory === cat
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/70 bg-muted/40 text-foreground hover:bg-muted"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between px-6 py-4 bg-muted/30 border-t border-border/50">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          ) : (
            <div />
          )}

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer"
            >
              Continue <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finish(!!firstAmount && parseFloat(firstAmount) > 0)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {firstAmount && parseFloat(firstAmount) > 0 ? "Save & Open Dashboard" : "Open Dashboard"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
