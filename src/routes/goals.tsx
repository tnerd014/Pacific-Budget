import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Target,
  Plus,
  ShieldCheck,
  ShieldAlert,
  Flame,
  ArrowUpRight,
  ArrowDownLeft,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  budgetActions,
  formatMoney,
  useBudget,
  type FinancialGoal,
} from "@/lib/budget-store";
import {
  calculateGoalStreakMonths,
  DEFAULT_GOAL_GUARDRAILS,
  evaluateGoalWithdrawal,
  type GuardrailEnforcement,
} from "@/lib/goal-guardrails";
import { toast } from "sonner";

export const Route = createFileRoute("/goals")({
  component: GoalsPage,
});

function GoalsPage() {
  const goals = useBudget((s) => s.goals || []);
  const currency = useBudget((s) => s.currency);
  const hidePageHeadings = useBudget((s) => s.hidePageHeadings);

  const [createOpen, setCreateOpen] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [initialAmount, setInitialAmount] = useState("");
  const [deadline, setDeadline] = useState("");
  const [enforcement, setEnforcement] = useState<GuardrailEnforcement>("warn_override");
  const [minRetainedPct, setMinRetainedPct] = useState("20");
  const [cooldownDays, setCooldownDays] = useState("7");
  const [minStreakMonths, setMinStreakMonths] = useState("0");
  const [emergencyExempt, setEmergencyExempt] = useState(true);

  const [actionGoal, setActionGoal] = useState<{ goal: FinancialGoal; mode: "deposit" | "withdraw" } | null>(null);
  const [actionAmount, setActionAmount] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [isEmergency, setIsEmergency] = useState(false);

  const summary = useMemo(() => {
    const totalSaved = goals.reduce((a, g) => a + g.currentAmount, 0);
    const totalTarget = goals.reduce((a, g) => a + g.targetAmount, 0);
    const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
    const bestStreak = goals.reduce((max, g) => Math.max(max, calculateGoalStreakMonths(g.contributions || [])), 0);
    return { totalSaved, totalTarget, pct, bestStreak };
  }, [goals]);

  const withdrawalEval = useMemo(() => {
    if (!actionGoal || actionGoal.mode !== "withdraw") return null;
    const amt = parseFloat(actionAmount);
    if (isNaN(amt) || amt <= 0) return null;
    return evaluateGoalWithdrawal(actionGoal.goal, amt, isEmergency);
  }, [actionGoal, actionAmount, isEmergency]);

  const handleCreateGoal = () => {
    const target = parseFloat(targetAmount);
    const initial = parseFloat(initialAmount) || 0;
    if (!goalName.trim() || isNaN(target) || target <= 0) {
      toast.error("Please enter a goal name and a valid target amount.");
      return;
    }
    budgetActions.addGoal({
      name: goalName.trim(),
      targetAmount: target,
      currentAmount: Math.max(0, initial),
      deadline: deadline || undefined,
      guardrails: {
        ...DEFAULT_GOAL_GUARDRAILS,
        enabled: true,
        enforcement,
        minRetainedPct: Math.min(90, Math.max(0, Number(minRetainedPct) || 0)),
        cooldownDays: Math.max(0, Number(cooldownDays) || 0),
        minStreakMonths: Math.max(0, Number(minStreakMonths) || 0),
        emergencyExempt,
      },
    });
    toast.success(`Goal "${goalName.trim()}" created`);
    setGoalName("");
    setTargetAmount("");
    setInitialAmount("");
    setDeadline("");
    setCreateOpen(false);
  };

  const handleGoalTransfer = (forceOverride = false) => {
    if (!actionGoal) return;
    const amt = parseFloat(actionAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Enter an amount greater than 0");
      return;
    }

    if (actionGoal.mode === "deposit") {
      budgetActions.contributeToGoal(actionGoal.goal.id, amt, actionNote);
      toast.success(`Added ${formatMoney(amt, currency)} to ${actionGoal.goal.name}`);
      setActionGoal(null);
      setActionAmount("");
      setActionNote("");
      return;
    }

    const check = evaluateGoalWithdrawal(actionGoal.goal, amt, isEmergency);
    if (!check.allowed && (!check.canOverride || !forceOverride)) {
      toast.error("Withdrawal blocked by goal guardrails", {
        description: check.violations[0],
      });
      return;
    }

    budgetActions.withdrawFromGoal(actionGoal.goal.id, amt, actionNote, isEmergency);
    toast.success(`Withdrew ${formatMoney(amt, currency)} from ${actionGoal.goal.name}`);
    setActionGoal(null);
    setActionAmount("");
    setActionNote("");
    setIsEmergency(false);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Compact Action Bar (no page header or Excel button) */}
      <div className="flex items-center justify-between gap-3">
        {!hidePageHeadings ? (
          <p className="text-xs text-muted-foreground">
            Savings pots you build toward a target — separate from <span className="font-medium text-foreground">Budgets</span> (monthly spending caps).
          </p>
        ) : (
          <div />
        )}
        <Button onClick={() => setCreateOpen(true)} size="sm" className="rounded-xl gap-1.5 shrink-0">
          <Plus className="h-4 w-4" />
          New Goal
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 border-emerald-500/20 bg-gradient-to-br from-emerald-500/10 via-card to-background">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Saved</p>
          <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {formatMoney(summary.totalSaved, currency)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            of {formatMoney(summary.totalTarget, currency)} target ({summary.pct}%)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Goals</p>
          <p className="text-2xl font-extrabold text-foreground mt-1">{goals.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Protected by savings guardrails</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Best Deposit Streak</p>
          <p className="text-2xl font-extrabold text-foreground mt-1 flex items-center gap-1.5">
            <Flame className="h-5 w-5 text-amber-500" />
            {summary.bestStreak} mo
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">Consecutive months funded</p>
        </Card>
      </div>

      {/* Goals Grid */}
      {goals.length === 0 ? (
        <Card className="p-8 text-center space-y-3 border-dashed">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
            <Target className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">No savings goals yet</h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Create an Emergency Fund, House Deposit, or Vacation Pot with optional withdrawal guardrails to keep your future self protected.
          </p>
          <Button onClick={() => setCreateOpen(true)} className="rounded-xl gap-1.5">
            <Plus className="h-4 w-4" /> Create your first goal
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((goal) => {
            const pct = goal.targetAmount > 0 ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100)) : 0;
            const streak = calculateGoalStreakMonths(goal.contributions || []);
            return (
              <Card key={goal.id} className="p-5 flex flex-col justify-between gap-4 border-border/70">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-foreground truncate">{goal.name}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="h-3 w-3" />
                          {goal.guardrails?.enforcement === "strict_block" ? "Strict Lock" : "Warn & Override"}
                        </span>
                        {streak > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400">
                            <Flame className="h-3 w-3" /> {streak}m streak
                          </span>
                        )}
                        {goal.deadline && (
                          <span className="text-[10px] text-muted-foreground">Target: {goal.deadline}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        budgetActions.deleteGoal(goal.id);
                        toast("Goal removed");
                      }}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                      title="Delete goal"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between mb-1.5">
                      <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(goal.currentAmount, currency)}
                      </span>
                      <span className="text-xs font-semibold text-muted-foreground">
                        {pct}% of {formatMoney(goal.targetAmount, currency)}
                      </span>
                    </div>
                    <Progress value={pct} className="h-2 [&>div]:bg-emerald-500" />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border/50">
                  <Button
                    size="sm"
                    className="flex-1 rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setActionGoal({ goal, mode: "deposit" });
                      setActionAmount("");
                      setActionNote("");
                    }}
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" /> Deposit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 rounded-xl gap-1.5"
                    onClick={() => {
                      setActionGoal({ goal, mode: "withdraw" });
                      setActionAmount("");
                      setActionNote("");
                      setIsEmergency(false);
                    }}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" /> Withdraw
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Goal Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>New Financial Goal</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Goal Name</Label>
              <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="e.g. Emergency Fund" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Target ({currency})</Label>
                <Input type="number" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} placeholder="500000" />
              </div>
              <div className="space-y-1.5">
                <Label>Starting Saved ({currency})</Label>
                <Input type="number" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)} placeholder="0" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Target Date (Optional)</Label>
              <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Savings Guardrails
              </p>
              <div className="flex gap-2">
                {(["warn_override", "strict_block"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEnforcement(m)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      enforcement === m ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
                    }`}
                  >
                    {m === "warn_override" ? "Warn & Override" : "Strict Lock"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px]">Min Retain %</Label>
                  <Input type="number" value={minRetainedPct} onChange={(e) => setMinRetainedPct(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Cooldown (d)</Label>
                  <Input type="number" value={cooldownDays} onChange={(e) => setCooldownDays(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Min Streak (m)</Label>
                  <Input type="number" value={minStreakMonths} onChange={(e) => setMinStreakMonths(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Allow emergency exemption</Label>
                <Switch checked={emergencyExempt} onCheckedChange={setEmergencyExempt} />
              </div>
            </div>

            <Button onClick={handleCreateGoal} className="w-full rounded-xl">
              Create Goal
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Deposit / Withdraw Dialog */}
      <Dialog open={!!actionGoal} onOpenChange={(o) => !o && setActionGoal(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {actionGoal?.mode === "deposit" ? "Deposit to" : "Withdraw from"} {actionGoal?.goal.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Amount ({currency})</Label>
              <Input
                type="number"
                autoFocus
                value={actionAmount}
                onChange={(e) => setActionAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Note (Optional)</Label>
              <Input value={actionNote} onChange={(e) => setActionNote(e.target.value)} placeholder="e.g. Monthly auto-save" />
            </div>

            {actionGoal?.mode === "withdraw" && (
              <div className="flex items-center justify-between rounded-xl bg-muted/30 p-3">
                <Label className="text-xs">Mark as Emergency Withdrawal</Label>
                <Switch checked={isEmergency} onCheckedChange={setIsEmergency} />
              </div>
            )}

            {withdrawalEval && withdrawalEval.violations.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5">
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 shrink-0" /> Guardrail Check
                </p>
                <ul className="list-disc pl-4 text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
                  {withdrawalEval.violations.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex gap-2">
              {withdrawalEval && !withdrawalEval.allowed && withdrawalEval.canOverride ? (
                <Button
                  variant="destructive"
                  onClick={() => handleGoalTransfer(true)}
                  className="w-full rounded-xl"
                >
                  Override Guardrail & Withdraw
                </Button>
              ) : (
                <Button
                  disabled={!!withdrawalEval && !withdrawalEval.allowed}
                  onClick={() => handleGoalTransfer(false)}
                  className="w-full rounded-xl"
                >
                  {actionGoal?.mode === "deposit" ? "Confirm Deposit" : "Confirm Withdrawal"}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
