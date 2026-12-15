import { type Transaction } from "./budget-store";

export interface PredictiveInsights {
  currentBalance: number;
  threeMonthForecast: number;
  burnRatePerMonth: number;
  topHurtingCategory: string | null;
  recommendedSavings: number;
}

export function generatePredictiveInsights(
  transactions: Transaction[],
  monthlyIncomeBudget: number,
  monthlyExpenseBudget: number
): PredictiveInsights {
  // Simple offline math implementation
  let totalIncome = 0;
  let totalExpense = 0;
  
  const categoryTotals: Record<string, number> = {};

  transactions.forEach((t) => {
    if (t.type === "income" || t.type === "reimbursement") {
      totalIncome += t.amount;
    } else if (t.type === "expense" || t.type === "advance") {
      totalExpense += t.amount;
      if (t.category) {
        categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
      }
    }
  });

  const currentBalance = totalIncome - totalExpense;

  // Find the top hurting category (highest spending)
  let topHurtingCategory: string | null = null;
  let maxSpend = 0;
  Object.entries(categoryTotals).forEach(([cat, amount]) => {
    if (amount > maxSpend) {
      maxSpend = amount;
      topHurtingCategory = cat;
    }
  });

  // Compute actual calendar-month span from expense transactions
  const expenseMonths = new Set<string>();
  transactions.forEach((t) => {
    if ((t.type === "expense" || t.type === "advance") && t.date) {
      expenseMonths.add(t.date.slice(0, 7));
    }
  });
  const activeMonths = Math.max(1, expenseMonths.size);
  const burnRatePerMonth = totalExpense > 0 ? totalExpense / activeMonths : monthlyExpenseBudget;
  const threeMonthForecast = currentBalance - (burnRatePerMonth * 3) + (monthlyIncomeBudget * 3);
  const recommendedSavings = monthlyIncomeBudget * 0.20;

  return {
    currentBalance,
    threeMonthForecast,
    burnRatePerMonth,
    topHurtingCategory,
    recommendedSavings,
  };
}
