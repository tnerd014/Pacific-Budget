import { type Transaction, type PlannedBill, formatMoney } from "./budget-store";

export interface RadarInsight {
  id: string;
  type: "warning" | "info" | "success" | "tip";
  icon: string;
  title: string;
  message: string;
  queryPrompt: string;
}

/**
 * Calculates real-time ambient financial radar insights from the ledger.
 */
export function generateAmbientFinancialRadar(
  transactions: Transaction[],
  monthlyIncomeBudget: number,
  monthlyExpenseBudget: number,
  plannedBills: PlannedBill[] = [],
  currency: string = "₦"
): RadarInsight[] {
  const insights: RadarInsight[] = [];
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];
  const currentMonthKey = todayStr.substring(0, 7);
  const currentDay = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthProgressPct = Math.round((currentDay / daysInMonth) * 100);

  const fmt = (n: number) => formatMoney(Math.abs(n), currency);

  // 1. Current Month Expenses & Income
  const currentMonthTxs = transactions.filter((t) => t.date && t.date.startsWith(currentMonthKey));
  let monthExpenses = 0;
  let monthIncome = 0;
  const catSpending: Record<string, number> = {};

  for (const t of currentMonthTxs) {
    if (t.type === "expense" || t.type === "advance") {
      monthExpenses += t.amount;
      if (t.category) {
        catSpending[t.category] = (catSpending[t.category] || 0) + t.amount;
      }
    } else if (t.type === "income" || t.type === "reimbursement") {
      monthIncome += t.amount;
    }
  }

  // 2. Budget Pace / Velocity Check
  if (monthlyExpenseBudget > 0) {
    const expenseProgressPct = Math.round((monthExpenses / monthlyExpenseBudget) * 100);
    const daysRemaining = daysInMonth - currentDay;

    if (expenseProgressPct >= 85 && daysRemaining > 5) {
      const remaining = Math.max(0, monthlyExpenseBudget - monthExpenses);
      const dailyAllowance = remaining / Math.max(1, daysRemaining);
      insights.push({
        id: "pace-critical",
        type: "warning",
        icon: "🧭",
        title: "Pacing Check",
        message: `${fmt(dailyAllowance)}/day keeps you on target for the remaining ${daysRemaining} days (${expenseProgressPct}% used).`,
        queryPrompt: "How can I adjust my pace for the rest of the month?",
      });
    } else if (expenseProgressPct > monthProgressPct + 20 && currentDay >= 7) {
      insights.push({
        id: "pace-ahead",
        type: "warning",
        icon: "⚡",
        title: "Faster Spending Pace",
        message: `Spending is moving ahead of schedule (${expenseProgressPct}% at day ${currentDay}/${daysInMonth}).`,
        queryPrompt: "Where did most of my money go so far this month?",
      });
    }
  }

  // 3. Upcoming or Unmatched Planned Bills
  const activeBills = (plannedBills || []).filter((b) => b.active);
  for (const bill of activeBills) {
    if (bill.dueDay) {
      const isDueSoon = bill.dueDay >= currentDay && bill.dueDay <= currentDay + 5;
      const isPastDue = bill.dueDay < currentDay;

      // Check if matched transaction exists this month
      const alreadyPaid = currentMonthTxs.some(
        (t) =>
          t.type === "expense" &&
          (t.category === bill.category ||
            t.name.toLowerCase().includes(bill.name.toLowerCase()) ||
            bill.name.toLowerCase().includes(t.name.toLowerCase()))
      );

      if (!alreadyPaid && (isDueSoon || isPastDue)) {
        insights.push({
          id: `bill-${bill.name}`,
          type: "info",
          icon: "📅",
          title: isPastDue ? "Unrecorded Subscription" : "Upcoming Bill",
          message: `${bill.name} (${fmt(bill.amount)}) is ${isPastDue ? `past due (Day ${bill.dueDay})` : `due in ${bill.dueDay - currentDay} days`}.`,
          queryPrompt: `Did I pay for ${bill.name} this month?`,
        });
        break; // Show 1 highest priority bill
      }
    }
  }

  // 4. Top Hurting Category Check
  const topCatEntry = Object.entries(catSpending).sort((a, b) => b[1] - a[1])[0];
  if (topCatEntry && monthExpenses > 0) {
    const [catName, catAmt] = topCatEntry;
    const catPct = Math.round((catAmt / monthExpenses) * 100);
    if (catPct >= 35 && catAmt > 1000) {
      insights.push({
        id: `top-cat-${catName}`,
        type: "tip",
        icon: "🍩",
        title: "Top Category Concentration",
        message: `${catName} accounts for ${catPct}% (${fmt(catAmt)}) of your spending this month.`,
        queryPrompt: `Break down my spending on ${catName} this month.`,
      });
    }
  }

  // 5. Projected Savings Milestone
  if (monthlyIncomeBudget > 0 && monthlyExpenseBudget > 0) {
    const projectedExpense = (monthExpenses / Math.max(1, currentDay)) * daysInMonth;
    const projectedSavings = Math.max(0, monthlyIncomeBudget - projectedExpense);
    if (projectedSavings > monthlyIncomeBudget * 0.15) {
      insights.push({
        id: "savings-milestone",
        type: "success",
        icon: "🎯",
        title: "Savings Trajectory",
        message: `On track to save ~${fmt(projectedSavings)} (${Math.round((projectedSavings / monthlyIncomeBudget) * 100)}% of income) this month.`,
        queryPrompt: "What is my projected 3-month financial balance?",
      });
    }
  }

  // Default fallback if no warnings
  if (insights.length === 0) {
    insights.push({
      id: "healthy-status",
      type: "success",
      icon: "✨",
      title: "Finances Stable",
      message: `Net cashflow is balanced across ${currentMonthTxs.length} transactions this month.`,
      queryPrompt: "Give me a quick summary of my financial health.",
    });
  }

  return insights.slice(0, 3);
}
