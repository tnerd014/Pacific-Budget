/**
 * Financial Goal Guardrails & Savings Streak Engine
 * Adapted from Payroll Pro's schemeRulesEngine.ts for personal/business savings discipline.
 */

export type GuardrailEnforcement = "warn_override" | "strict_block";

export interface GoalGuardrails {
  enabled: boolean;
  enforcement: GuardrailEnforcement;
  /** Minimum percentage of goal balance to keep retained after a partial withdrawal (0-90) */
  minRetainedPct: number;
  /** Cooldown in days required between withdrawals */
  cooldownDays: number;
  /** Minimum consecutive monthly deposit streak required before non-emergency withdrawal */
  minStreakMonths: number;
  /** Automatically exempt withdrawals marked as emergencies */
  emergencyExempt: boolean;
}

export interface GoalContribution {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  type: "deposit" | "withdrawal";
  note?: string;
  isEmergency?: boolean;
}

export interface FinancialGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string; // YYYY-MM-DD
  category?: string;
  color?: string;
  createdAt: string;
  contributions: GoalContribution[];
  guardrails: GoalGuardrails;
}

export const DEFAULT_GOAL_GUARDRAILS: GoalGuardrails = {
  enabled: true,
  enforcement: "warn_override",
  minRetainedPct: 20,
  cooldownDays: 7,
  minStreakMonths: 0,
  emergencyExempt: true,
};

export interface GuardrailEvaluation {
  allowed: boolean;
  canOverride: boolean;
  violations: string[];
  streakMonths: number;
  retainedPctAfter: number;
}

/**
 * Calculates consecutive monthly deposit streak ending in the current or previous month.
 */
export function calculateGoalStreakMonths(contributions: GoalContribution[]): number {
  const depositMonths = new Set<string>();
  for (const c of contributions) {
    if (c.type === "deposit" && c.amount > 0 && c.date) {
      depositMonths.add(c.date.slice(0, 7));
    }
  }
  if (depositMonths.size === 0) return 0;

  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth(); // 0-indexed

  const keyFor = (yr: number, mo: number) => `${yr}-${String(mo + 1).padStart(2, "0")}`;

  // Allow streak to start from current month OR previous month (if user hasn't deposited yet this month)
  if (!depositMonths.has(keyFor(y, m))) {
    m -= 1;
    if (m < 0) {
      m = 11;
      y -= 1;
    }
    if (!depositMonths.has(keyFor(y, m))) return 0;
  }

  let streak = 0;
  while (depositMonths.has(keyFor(y, m))) {
    streak += 1;
    m -= 1;
    if (m < 0) {
      m = 11;
      y -= 1;
    }
  }
  return streak;
}

/**
 * Evaluates whether a withdrawal from a financial goal complies with its guardrails.
 */
export function evaluateGoalWithdrawal(
  goal: FinancialGoal,
  withdrawAmount: number,
  isEmergency = false
): GuardrailEvaluation {
  const streakMonths = calculateGoalStreakMonths(goal.contributions || []);
  const remaining = Math.max(0, goal.currentAmount - withdrawAmount);
  const retainedPctAfter =
    goal.currentAmount > 0 ? Math.round((remaining / goal.currentAmount) * 100) : 0;

  if (withdrawAmount <= 0 || withdrawAmount > goal.currentAmount) {
    return {
      allowed: false,
      canOverride: false,
      violations: ["Withdrawal amount must be greater than 0 and within the current goal balance."],
      streakMonths,
      retainedPctAfter,
    };
  }

  const rules = goal.guardrails || DEFAULT_GOAL_GUARDRAILS;
  if (!rules.enabled || (isEmergency && rules.emergencyExempt)) {
    return {
      allowed: true,
      canOverride: true,
      violations: [],
      streakMonths,
      retainedPctAfter,
    };
  }

  const violations: string[] = [];

  // 1. Minimum retained balance check
  if (rules.minRetainedPct > 0 && retainedPctAfter < rules.minRetainedPct) {
    violations.push(
      `Retained balance would drop to ${retainedPctAfter}% (guardrail minimum: ${rules.minRetainedPct}%).`
    );
  }

  // 2. Cooldown check since last withdrawal
  if (rules.cooldownDays > 0) {
    const lastWithdrawal = (goal.contributions || [])
      .filter((c) => c.type === "withdrawal")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (lastWithdrawal) {
      const daysSince = Math.floor(
        (Date.now() - new Date(lastWithdrawal.date).getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysSince < rules.cooldownDays) {
        violations.push(
          `Cooldown active: ${rules.cooldownDays - daysSince} day(s) left since your last withdrawal (${lastWithdrawal.date}).`
        );
      }
    }
  }

  // 3. Consecutive monthly streak check
  if (rules.minStreakMonths > 0 && streakMonths < rules.minStreakMonths) {
    violations.push(
      `Requires ${rules.minStreakMonths} consecutive deposit month(s) first (current streak: ${streakMonths}).`
    );
  }

  const hasViolations = violations.length > 0;
  return {
    allowed: !hasViolations,
    canOverride: !hasViolations || rules.enforcement === "warn_override",
    violations,
    streakMonths,
    retainedPctAfter,
  };
}
