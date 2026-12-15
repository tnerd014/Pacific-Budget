import { getBudgetState, type Transaction, formatMoney } from "./budget-store";

/**
 * Common English stop words to ignore when extracting query search terms
 */
const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with",
  "by", "from", "up", "about", "into", "over", "after", "is", "are", "was", "were",
  "be", "been", "being", "have", "has", "had", "do", "does", "did", "how", "much",
  "many", "what", "where", "when", "who", "which", "why", "can", "could", "would",
  "should", "will", "show", "me", "tell", "give", "list", "find", "all", "my",
  "i", "you", "he", "she", "it", "we", "they", "spent", "spend", "spending",
  "pay", "paid", "paying", "bought", "buy", "cost", "total", "transactions",
  "transaction", "records", "record", "money", "budget", "expenses", "expense",
  "income", "incomes", "details", "summary", "please", "thanks", "hello", "hi", "hey"
]);

/**
 * Extracts searchable keywords, categories, and date tokens from user query.
 */
export function extractQueryTokens(query: string): {
  keywords: string[];
  year?: string;
  month?: string;
} {
  const normalized = query.toLowerCase().trim();
  const rawWords = normalized.replace(/[^\w\s-]/g, " ").split(/\s+/).filter(Boolean);

  // Detect 4-digit year (e.g. 2020 - 2030)
  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : undefined;

  // Month mapping
  const monthMap: Record<string, string> = {
    january: "01", jan: "01",
    february: "02", feb: "02",
    march: "03", mar: "03",
    april: "04", apr: "04",
    may: "05",
    june: "06", jun: "06",
    july: "07", jul: "07",
    august: "08", aug: "08",
    september: "09", sep: "09", sept: "09",
    october: "10", oct: "10",
    november: "11", nov: "11",
    december: "12", dec: "12",
  };

  let month: string | undefined;
  for (const [name, num] of Object.entries(monthMap)) {
    const regex = new RegExp(`\\b${name}\\b`, "i");
    if (regex.test(normalized)) {
      month = num;
      break;
    }
  }

  // Filter out stop words and short numbers
  const keywords = rawWords.filter((w) => {
    if (w.length < 2) return false;
    if (STOP_WORDS.has(w)) return false;
    if (w === year) return false;
    if (monthMap[w]) return false;
    return true;
  });

  return { keywords, year, month };
}

/**
 * Fast relevance scoring & retrieval over thousands of transactions.
 */
export function findRelevantTransactions(
  userQuery: string,
  transactions: Transaction[],
  maxResults = 35
): { matches: Transaction[]; totalAmount: number; matchCount: number } {
  if (!userQuery || !transactions.length) {
    return { matches: [], totalAmount: 0, matchCount: 0 };
  }

  const { keywords, year, month } = extractQueryTokens(userQuery);

  // If no specific filters or keywords were extracted, return empty
  if (keywords.length === 0 && !year && !month) {
    return { matches: [], totalAmount: 0, matchCount: 0 };
  }

  const scored: Array<{ tx: Transaction; score: number }> = [];
  let totalMatchedAmount = 0;

  for (let i = 0; i < transactions.length; i++) {
    const t = transactions[i];
    let score = 0;

    const tDate = t.date || "";
    const tYear = tDate.substring(0, 4);
    const tMonth = tDate.substring(5, 7);
    const tName = (t.name || "").toLowerCase();
    const tCat = (t.category || "").toLowerCase();
    const tNotes = (t.notes || "").toLowerCase();
    const tSource = (t.source || "").toLowerCase();

    // Date filters
    if (year && tYear !== year) continue;
    if (month && tMonth !== month) continue;

    if (year) score += 2;
    if (month) score += 3;

    // Keyword matching
    if (keywords.length > 0) {
      let keywordHits = 0;
      for (let k = 0; k < keywords.length; k++) {
        const kw = keywords[k];
        if (tName.includes(kw)) {
          score += 10;
          keywordHits++;
        }
        if (tCat.includes(kw)) {
          score += 8;
          keywordHits++;
        }
        if (tNotes.includes(kw)) {
          score += 5;
          keywordHits++;
        }
        if (tSource.includes(kw)) {
          score += 4;
          keywordHits++;
        }
      }

      // If user had keywords but this transaction matched none of them, skip
      if (keywordHits === 0) continue;
    }

    scored.push({ tx: t, score });
    totalMatchedAmount += t.amount;
  }

  // Sort by score descending, then by date descending
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.tx.date.localeCompare(a.tx.date);
  });

  const matches = scored.slice(0, maxResults).map((s) => s.tx);

  return {
    matches,
    totalAmount: totalMatchedAmount,
    matchCount: scored.length,
  };
}

/**
 * Builds an intelligent, multi-layered data snapshot for the AI Assistant.
 * Includes:
 * 1. Global all-time metrics & multi-year rollups
 * 2. Recent 6-month category trends & active budget targets
 * 3. Planned/recurring bills
 * 4. Dynamically searched historical records matching the user's specific query
 * 5. Recent baseline transactions
 */
export function buildSmartAiContext(userQuery: string = ""): string {
  const s = getBudgetState();
  const today = new Date().toISOString().split("T")[0];
  const currentMonthKey = today.substring(0, 7);

  // 1. All-time global & multi-year rollups
  let totalIncome = 0;
  let totalExpense = 0;
  const yearlyRollup: Record<string, { income: number; expense: number; count: number }> = {};
  const merchantTotals: Record<string, { amount: number; count: number }> = {};
  const catByMonth: Record<string, Record<string, number>> = {};

  for (let i = 0; i < s.transactions.length; i++) {
    const t = s.transactions[i];
    const isInc = t.type === "income" || t.type === "reimbursement";
    const isExp = t.type === "expense" || t.type === "advance";

    if (isInc) totalIncome += t.amount;
    if (isExp) totalExpense += t.amount;

    const y = t.date ? t.date.substring(0, 4) : "Unknown";
    const m = t.date ? t.date.substring(0, 7) : "Unknown";

    if (!yearlyRollup[y]) yearlyRollup[y] = { income: 0, expense: 0, count: 0 };
    if (isInc) yearlyRollup[y].income += t.amount;
    if (isExp) yearlyRollup[y].expense += t.amount;
    yearlyRollup[y].count++;

    if (isExp && t.category) {
      if (!catByMonth[m]) catByMonth[m] = {};
      catByMonth[m][t.category] = (catByMonth[m][t.category] || 0) + t.amount;
    }

    if (isExp && t.name) {
      const cleanName = t.name.trim();
      if (!merchantTotals[cleanName]) merchantTotals[cleanName] = { amount: 0, count: 0 };
      merchantTotals[cleanName].amount += t.amount;
      merchantTotals[cleanName].count++;
    }
  }

  const currentBalance = totalIncome - totalExpense;

  // Yearly summary text
  const sortedYears = Object.keys(yearlyRollup).sort().reverse();
  const yearlySummaryText = sortedYears
    .map(
      (y) =>
        `${y} (${yearlyRollup[y].count} txs): Inc ${s.currency}${yearlyRollup[y].income.toLocaleString()} | Exp ${s.currency}${yearlyRollup[y].expense.toLocaleString()}`
    )
    .join(" • ") || "None";

  // Top 8 all-time merchants
  const topMerchants = Object.entries(merchantTotals)
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 8)
    .map(([name, data]) => `${name}: ${s.currency}${data.amount.toLocaleString()} (${data.count}x)`)
    .join(", ");

  // 2. Budget Targets
  const monthBudget = s.monthlyBudgets[currentMonthKey] || {
    income: s.monthlyIncomeBudget,
    expense: s.monthlyExpenseBudget,
  };

  const plannedBillsSummary =
    (s.plannedBills || [])
      .map(
        (b) =>
          `${b.name} (${s.currency}${b.amount}, Cat: ${b.category}${b.dueDay ? `, Due: ${b.dueDay}` : ""}, Active: ${b.active ? "Yes" : "No"})`
      )
      .join("; ") || "None";

  // 3. 6-Month Category Breakdown
  const recentMonths = Object.keys(catByMonth).sort().reverse().slice(0, 6);
  const topCatsByMonth = recentMonths
    .map((m) => {
      const top = Object.entries(catByMonth[m])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([c, a]) => `${c}:${s.currency}${a.toLocaleString()}`)
        .join(", ");
      return `${m}=(${top})`;
    })
    .join(" | ");

  // 4. Dynamic query-specific historical matches
  const { matches: relevantMatches, totalAmount: relevantTotal, matchCount: totalRelevantCount } =
    findRelevantTransactions(userQuery, s.transactions, 35);

  let relevantSection = "";
  if (relevantMatches.length > 0) {
    const lines = relevantMatches.map(
      (t) =>
        `• ${t.date} [${t.type.toUpperCase()}] ${t.name}: ${s.currency}${t.amount.toLocaleString()} (${t.category})${t.notes ? ` - ${t.notes}` : ""}${t.source ? ` (Source: ${t.source})` : ""}`
    );
    relevantSection = `
[DYNAMIC QUERY-MATCHED HISTORICAL TRANSACTIONS]
Search matches found in all ${s.transactions.length.toLocaleString()} records: ${totalRelevantCount} matching transactions (Total sum: ${s.currency}${relevantTotal.toLocaleString()}).
Top matched items:
${lines.join("\n")}
[END DYNAMIC MATCHES]
`;
  }

  // 5. Recent baseline transactions (most recent 25)
  const recentTx = [...s.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25);

  const recentTxText = recentTx
    .map(
      (t) =>
        `• ${t.date} [${t.type.toUpperCase()}] ${t.name}: ${s.currency}${t.amount.toLocaleString()} (${t.category})${t.notes ? ` - ${t.notes}` : ""}${t.source ? ` (Source: ${t.source})` : ""}`
    )
    .join("\n");

  return `[COMPREHENSIVE BUDGET & FINANCIAL SNAPSHOT]
Today's Date: ${today}
Currency: ${s.currency}
Total Transactions in Database: ${s.transactions.length.toLocaleString()}
All-Time Net Balance: ${s.currency}${currentBalance.toLocaleString()} (Lifetime Income: ${s.currency}${totalIncome.toLocaleString()} | Lifetime Expenses: ${s.currency}${totalExpense.toLocaleString()})

Multi-Year Historical Rollup:
${yearlySummaryText}

Top All-Time Spending Merchants/Payees:
${topMerchants || "None"}

Current Month Budget Target (${currentMonthKey}): Income ${s.currency}${monthBudget.income.toLocaleString()} | Expense ${s.currency}${monthBudget.expense.toLocaleString()}
Active Expense Categories: ${s.expenseCategories.join(", ")}
Active Income Categories: ${s.incomeCategories.join(", ")}
Active Transfer Categories: ${s.transferCategories.join(", ")}
Active Advance Categories: ${s.advanceCategories.join(", ")}
Payment/Bank Sources: ${s.sources.join(", ") || "None"}
Current Theme: ${s.theme}
Planned Bills / Subscriptions: ${plannedBillsSummary}
Recent 6-Month Category Spending: ${topCatsByMonth || "None"}
${relevantSection}
Recent Transactions (Latest ${recentTx.length}):
${recentTxText || "No transactions recorded yet."}
[END SNAPSHOT]`;
}

/**
 * Enhanced Offline Rule Engine with full historical search & calculations.
 */
export function generateOfflineSmartReply(userText: string): string {
  const s = getBudgetState();
  const totalIncome = s.transactions
    .filter((t) => t.type === "income" || t.type === "reimbursement")
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = s.transactions
    .filter((t) => t.type === "expense" || t.type === "advance")
    .reduce((sum, t) => sum + t.amount, 0);
  const balance = totalIncome - totalExpense;
  const fmt = (n: number) => formatMoney(Math.abs(n), s.currency);
  const lower = userText.toLowerCase().trim();

  // 1. Check if user is asking about a specific merchant, category, or date filter
  const { matches, totalAmount, matchCount } = findRelevantTransactions(userText, s.transactions, 10);
  if (matches.length > 0 && (lower.includes("how much") || lower.includes("spend") || lower.includes("find") || lower.includes("show") || lower.includes("uber") || lower.includes("amazon") || lower.includes("netflix") || lower.includes("salary") || lower.includes("rent") || lower.includes("202"))) {
    const list = matches.slice(0, 5).map((t) => `• **${t.name}** (${t.date}): ${fmt(t.amount)} [${t.category}]`).join("\n");
    return `Found **${matchCount}** matching records totaling **${fmt(totalAmount)}**:\n\n${list}${matchCount > 5 ? `\n\n*(and ${matchCount - 5} more historical records)*` : ""}`;
  }

  // 2. Active planned bills query
  if (lower.includes("bill") || lower.includes("subscription")) {
    const activeBills = (s.plannedBills || []).filter((b) => b.active);
    if (activeBills.length === 0) return "You have no active planned bills recorded right now.";
    const list = activeBills
      .map((b) => `• **${b.name}**: ${fmt(b.amount)} (${b.category}${b.dueDay ? `, Due day ${b.dueDay}` : ""})`)
      .join("\n");
    return `Here are your active planned bills:\n${list}`;
  }

  // 3. Recent transactions query
  if (lower.includes("recent") || lower.includes("transaction") || lower.includes("last purchase")) {
    const recent = [...s.transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
    if (recent.length === 0) return "No transactions recorded yet.";
    const list = recent
      .map((t) => `• **${t.name}** (${t.date}): ${fmt(t.amount)} [${t.category}]`).join("\n");
    return `Your 5 most recent transactions:\n${list}`;
  }

  // 4. Overspending & highest category
  const catTotals: Record<string, number> = {};
  s.transactions.forEach((t) => {
    if ((t.type === "expense" || t.type === "advance") && t.category) {
      catTotals[t.category] = (catTotals[t.category] || 0) + t.amount;
    }
  });
  const topCat = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];

  if (lower.includes("overspend") || lower.includes("over spend")) {
    return topCat
      ? `Based on all **${s.transactions.length.toLocaleString()}** recorded transactions, your highest spending category is **${topCat[0]}** with total spending of **${fmt(topCat[1])}**.`
      : "Add more transactions and I'll identify your biggest overspending areas.";
  }

  // 5. Affordability
  if (lower.includes("afford") || lower.includes("purchase")) {
    return balance >= 0
      ? `Your current net balance is **${fmt(balance)}** — you likely have room for a purchase. Keep your monthly savings target of **${fmt(s.monthlyIncomeBudget * 0.2)}** in mind.`
      : `Your balance is currently **${fmt(balance)}** (negative). A large purchase right now may strain your finances.`;
  }

  // 6. Savings targets
  if (lower.includes("save") || lower.includes("saving")) {
    return `A healthy savings target is 20% of your income — for you that's **${fmt(s.monthlyIncomeBudget * 0.2)}/month**.`;
  }

  // 7. 3-Month forecast
  if (lower.includes("3 month") || lower.includes("three month") || lower.includes("forecast") || lower.includes("balance")) {
    const forecast = balance - totalExpense * 3 + s.monthlyIncomeBudget * 3;
    return `Based on your overall cashflow, your estimated 3-month balance is **${forecast >= 0 ? "+" : "-"}${fmt(forecast)}**.`;
  }

  // 8. Category hurting most
  if (lower.includes("categor") || lower.includes("hurt")) {
    return topCat
      ? `The category with your highest spend is **${topCat[0]}** — total spending of **${fmt(topCat[1])}**.`
      : "Add some transactions and I'll identify your biggest spending areas.";
  }

  return `I'm operating in **Local Assistant Mode**! Your current all-time net balance is **${fmt(balance)}** across **${s.transactions.length.toLocaleString()}** transactions. (Tip: You can switch to Online Mode with an AI Key for deep conversational analysis!)`;
}
