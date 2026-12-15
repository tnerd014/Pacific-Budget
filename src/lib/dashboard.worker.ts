/**
 * dashboard.worker.ts — O(N) Single-Pass Aggregation Engine with Transaction Caching
 * Collapsed 72 .filter()/.reduce() passes into a single O(N) bucket sweep + cached tx list.
 */
import type { Transaction } from "@/lib/budget-store";

export interface ComputePayload {
  transactions?: Transaction[];
  year: number;
  month: number;
  incomeBudget: number;
  expenseBudget: number;
  monthlyBudgets?: Record<string, { income: number; expense: number }>;
  breakdownType: "income" | "expense";
  cashflowView: "monthly" | "daily";
  advancesView: "filtered" | "all-time";
  source: string | null;
}

export interface ComputeResult {
  monthIncome: number;
  monthExpense: number;
  yearIncome: number;
  yearExpense: number;
  totalAdvance: number;
  totalReimbursement: number;
  currentCashfloat: number;
  chartData: { month: string; Income: number; Expense: number }[];
  dailyChartData: { day: string; Income: number; Expense: number }[];
  monthlyBudgetVariance: {
    month: string;
    monthShort: string;
    Income: number;
    Expense: number;
    IncomeBudget: number;
    ExpenseBudget: number;
    NetCashflow: number;
  }[];
  categoryBreakdown: { name: string; value: number; pct: number }[];
  incomeByCategoryData: { name: string; value: number }[];
  expenseByCategoryData: { name: string; value: number }[];
  advancesByCategory: { name: string; amount: number }[];
  reimbursementsByCategory: { name: string; amount: number }[];
  currentTotalAdvance: number;
  currentTotalReimbursement: number;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORTS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let cachedTransactions: Transaction[] = [];

function compute(p: ComputePayload): ComputeResult {
  if (p.transactions) cachedTransactions = p.transactions;
  const transactions = cachedTransactions;
  const { year, month, incomeBudget, expenseBudget, monthlyBudgets, breakdownType, cashflowView, advancesView, source } = p;

  const selectedYear = year === -1 ? null : year;
  const selectedMonth = month === -1 ? null : month + 1;
  const selectedSource = source || null;
  const effYear = year === -1 ? new Date().getFullYear() : year;
  const needDaily = cashflowView === "daily" && month !== -1;
  const daysInMonth = needDaily ? new Date(effYear, month + 1, 0).getDate() : 0;

  let monthIncome = 0, monthExpense = 0;
  let yearIncome = 0, yearExpense = 0;
  let totalIncome = 0, totalExpense = 0;
  let totalAdvance = 0, totalReimbursement = 0;
  let currentTotalAdvance = 0, currentTotalReimbursement = 0;

  // Single-pass typed buckets — zero repeated .filter()/.reduce() scans!
  const monthlyInc = new Float64Array(12);
  const monthlyExp = new Float64Array(12);
  const dailyInc = needDaily ? new Float64Array(daysInMonth) : null;
  const dailyExp = needDaily ? new Float64Array(daysInMonth) : null;

  const bkMap = new Map<string, number>();
  const incMap = new Map<string, number>();
  const expMap = new Map<string, number>();
  const advMap = new Map<string, number>();
  const reimMap = new Map<string, number>();

  for (let i = 0; i < transactions.length; i++) {
    const t = transactions[i];
    const type = t.type;
    const amt = t.amount;

    // All-time advances tracking when advancesView === "all-time"
    if (advancesView === "all-time") {
      if (type === "advance") {
        advMap.set(t.category, (advMap.get(t.category) ?? 0) + amt);
        currentTotalAdvance += amt;
      } else if (type === "reimbursement") {
        reimMap.set(t.category, (reimMap.get(t.category) ?? 0) + amt);
        currentTotalReimbursement += amt;
      }
    }

    if (selectedSource && t.source !== selectedSource) continue;

    if (type === "income") totalIncome += amt;
    else if (type === "expense") totalExpense += amt;
    else if (type === "advance") totalAdvance += amt;
    else if (type === "reimbursement") totalReimbursement += amt;

    const d = t.date;
    if (!d || d.length < 10) continue;
    const txYear = (d.charCodeAt(0) - 48) * 1000 + (d.charCodeAt(1) - 48) * 100 + (d.charCodeAt(2) - 48) * 10 + (d.charCodeAt(3) - 48);
    if (selectedYear !== null && txYear !== selectedYear) continue;

    const txMonth = (d.charCodeAt(5) - 48) * 10 + (d.charCodeAt(6) - 48); // 1..12
    const mIdx = txMonth - 1;
    if (mIdx >= 0 && mIdx < 12) {
      if (type === "income") {
        yearIncome += amt;
        monthlyInc[mIdx] += amt;
      } else if (type === "expense") {
        yearExpense += amt;
        monthlyExp[mIdx] += amt;
      }
    }

    if (selectedMonth !== null && txMonth !== selectedMonth) continue;

    if (type === "income") {
      monthIncome += amt;
      incMap.set(t.category, (incMap.get(t.category) ?? 0) + amt);
    } else if (type === "expense") {
      monthExpense += amt;
      expMap.set(t.category, (expMap.get(t.category) ?? 0) + amt);
    }

    if (type === breakdownType) {
      bkMap.set(t.category, (bkMap.get(t.category) ?? 0) + amt);
    }

    if (advancesView !== "all-time") {
      if (type === "advance") {
        advMap.set(t.category, (advMap.get(t.category) ?? 0) + amt);
        currentTotalAdvance += amt;
      } else if (type === "reimbursement") {
        reimMap.set(t.category, (reimMap.get(t.category) ?? 0) + amt);
        currentTotalReimbursement += amt;
      }
    }

    if (needDaily && dailyInc && dailyExp) {
      const txDay = (d.charCodeAt(8) - 48) * 10 + (d.charCodeAt(9) - 48);
      const dIdx = txDay - 1;
      if (dIdx >= 0 && dIdx < daysInMonth) {
        if (type === "income") dailyInc[dIdx] += amt;
        else if (type === "expense") dailyExp[dIdx] += amt;
      }
    }
  }

  const currentCashfloat = totalIncome + totalReimbursement - totalExpense - totalAdvance;

  const chartData = new Array(12);
  const monthlyBudgetVariance = new Array(12);
  for (let i = 0; i < 12; i++) {
    const mInc = monthlyInc[i];
    const mExp = monthlyExp[i];
    chartData[i] = { month: MONTH_SHORTS[i], Income: mInc, Expense: mExp };

    const ymKey = `${effYear}-${i < 9 ? "0" : ""}${i + 1}`;
    const override = monthlyBudgets?.[ymKey];
    monthlyBudgetVariance[i] = {
      month: MONTHS[i],
      monthShort: MONTH_SHORTS[i],
      Income: mInc,
      Expense: mExp,
      IncomeBudget: override?.income ?? incomeBudget,
      ExpenseBudget: override?.expense ?? expenseBudget,
      NetCashflow: mInc - mExp,
    };
  }

  const dailyChartData = needDaily && dailyInc && dailyExp
    ? Array.from({ length: daysInMonth }, (_, i) => ({
        day: String(i + 1),
        Income: dailyInc[i],
        Expense: dailyExp[i],
      }))
    : [];

  let bkTotal = 0;
  for (const v of bkMap.values()) bkTotal += v;
  const categoryBreakdown = [...bkMap.entries()]
    .map(([name, value]) => ({ name, value, pct: bkTotal > 0 ? Math.round((value / bkTotal) * 100) : 0 }))
    .sort((a, b) => b.value - a.value);

  const incomeByCategoryData = [...incMap.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const expenseByCategoryData = [...expMap.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const advancesByCategory = [...advMap.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const reimbursementsByCategory = [...reimMap.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);

  return {
    monthIncome, monthExpense, yearIncome, yearExpense,
    totalAdvance, totalReimbursement, currentCashfloat,
    chartData, dailyChartData, monthlyBudgetVariance,
    categoryBreakdown, incomeByCategoryData, expenseByCategoryData,
    advancesByCategory, reimbursementsByCategory,
    currentTotalAdvance, currentTotalReimbursement,
  };
}

self.onmessage = (e: MessageEvent<{ type: string; payload: any }>) => {
  if (e.data.type === "SET_TRANSACTIONS") {
    cachedTransactions = e.data.payload || [];
  } else if (e.data.type === "COMPUTE") {
    const result = compute(e.data.payload);
    self.postMessage({ type: "RESULT", payload: result });
  }
};
