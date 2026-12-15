export interface ParsedShareTransaction {
  type: "income" | "expense" | "transfer" | "advance" | "reimbursement";
  date: string;
  name: string;
  category: string;
  amount: number;
  notes?: string;
}

function toDateString(value: string | undefined): string {
  if (!value) return new Date().toISOString().slice(0, 10);
  const trimmed = value.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.exec(trimmed);
  if (iso) return trimmed;
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(trimmed);
  if (slash) {
    const [, day, month, year] = slash;
    const fullYear = year.length === 2 ? `20${year}` : year;
    const yyyy = Number(fullYear);
    const mm = Number(month);
    const dd = Number(day);
    const date = new Date(yyyy, mm - 1, dd);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

export function parseSharedTextToTransaction(text: string): ParsedShareTransaction | null {
  const normalized = text.replace(/\r/g, " ").trim();
  if (!normalized) return null;

  const amountMatch = normalized.match(/([0-9][0-9,]*(?:\.\d{1,2})?)/);
  if (!amountMatch) return null;

  const amount = Number(amountMatch[1].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const lowered = normalized.toLowerCase();
  const isIncome = /receipt|received|deposit|credit|refund|income|paid in|money in/.test(lowered);
  const dateMatch = normalized.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/);

  const lines = normalized
    .split(/\n|\r/)
    .map((line) => line.trim())
    .filter(Boolean);

  const fallbackName = lines.find((line) => !/amount|total|balance|paid|receipt|invoice|date/i.test(line)) ?? "Shared item";
  const name = fallbackName.replace(/\s+/g, " ").slice(0, 80);

  return {
    type: isIncome ? "income" : "expense",
    date: toDateString(dateMatch?.[1]),
    name,
    category: isIncome ? "Other Income" : "Uncategorised",
    amount,
    notes: normalized.slice(0, 160),
  };
}
