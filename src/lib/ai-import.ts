/**
 * ai-import.ts
 * AI-powered bank statement PDF parser with multi-provider support (OpenAI, Gemini, Anthropic, Grok, Groq).
 * Fine-tuned for extreme precision across international and Nigerian bank statements (OPay, PalmPay, Kuda, GTBank, Zenith, Access, Chase, etc.).
 * Client-side processing with robust chunking, schema validation, and noise filtering.
 */

import type { Transaction, TxType, AiProvider } from "./budget-store";
import { PdfPasswordRequired, parseDate } from "./bank-parser";
export { PdfPasswordRequired };

// ─── Types ────────────────────────────────────────────────────────────────────

export type ImportAiProvider = AiProvider | "auto";
export type { AiProvider };

export interface ImportedTransaction extends Omit<Transaction, "id"> {
  source?: string;
  importedAt?: string;
}

export interface ParseResult {
  transactions: ImportedTransaction[];
  rawText: string;
  provider: AiProvider | "auto";
}

// ─── PDF text extraction ──────────────────────────────────────────────────────

/**
 * Extract plain text from a PDF file using pdf.js.
 * Preserves clean line order without butchering column spacing.
 */
export async function extractPdfText(file: File, password?: string): Promise<string> {
  const buffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(buffer);

  // Ensure local pdf.js worker is used instead of CDN
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  let pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>["promise"]>;
  try {
    pdf = await pdfjsLib.getDocument({
      data: uint8,
      ...(password ? { password } : {}),
    }).promise;
  } catch (err: unknown) {
    const name = (err as { name?: string }).name;
    if (name === "PasswordException") {
      const code = (err as { code?: number }).code;
      throw new PdfPasswordRequired(code === 2);
    }
    throw err;
  }

  const pageTexts: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    
    interface Item {
      x: number;
      y: number;
      text: string;
    }
    const items: Item[] = [];
    for (const raw of content.items) {
      if (!("str" in raw) || !raw.str.trim()) continue;
      const transform = (raw as any).transform;
      const x = transform ? transform[4] : 0;
      const y = transform ? transform[5] : 0;
      items.push({ x, y, text: raw.str.trim() });
    }

    // Sort items top-to-bottom (Y descending), then left-to-right (X ascending)
    items.sort((a, b) => b.y - a.y || a.x - b.x);

    // Group items into lines using continuous horizontal proximity clustering (tolerance 2.5px)
    interface ClusteredLine {
      baseY: number;
      items: Item[];
    }
    const lines: ClusteredLine[] = [];
    for (const it of items) {
      const matched = lines.find((l) => Math.abs(l.baseY - it.y) <= 2.5);
      if (matched) {
        matched.items.push(it);
      } else {
        lines.push({ baseY: it.y, items: [it] });
      }
    }

    // Sort lines top to bottom
    lines.sort((a, b) => b.baseY - a.baseY);

    const pageLines: string[] = [];
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x);
      const lineStr = l.items.map((it) => it.text).join(" ").replace(/\s+/g, " ").trim();
      if (lineStr) pageLines.push(lineStr);
    }

    if (pageLines.length > 0) {
      pageTexts.push(pageLines.join("\n"));
    } else {
      const rawFallback = content.items.map((it: any) => ("str" in it ? it.str : "")).join(" ").trim();
      if (rawFallback) pageTexts.push(rawFallback);
    }
  }

  return pageTexts.join("\n\n--- Page Break ---\n\n");
}

// ─── Provider detection ────────────────────────────────────────────────────────

export function detectProvider(apiKey: string): AiProvider {
  const trimmed = apiKey.trim();
  if (trimmed.startsWith("xai-")) return "grok";
  if (trimmed.startsWith("gsk_")) return "groq";
  if (trimmed.startsWith("sk-ant-")) return "anthropic";
  if (trimmed.startsWith("AIza") || trimmed.startsWith("AQ.") || trimmed.startsWith("ya29.")) return "gemini";
  if (trimmed.startsWith("sk-")) return "openai";
  return "gemini"; // Default to Gemini if unsure
}

// ─── Precision Structured Prompt ───────────────────────────────────────────────

function buildPrompt(
  rawText: string,
  source: string,
  incomeCategories?: string[],
  expenseCategories?: string[],
): string {
  const incomeList = incomeCategories?.length 
    ? incomeCategories.join(", ") 
    : "Salary, Bonuses, Freelance/Consulting Income, Business Revenue, Transfers In, Interest Income, Rental Income, Dividends, Gifts, Other Income";
  const expenseList = expenseCategories?.length
    ? expenseCategories.join(", ")
    : "Food & Dining, Groceries, Rent/Mortgage, Utilities, Transportation, Shopping, Healthcare, Entertainment, Subscriptions, Transfers Out, Bank Charges, Other Miscellaneous";

  return `You are a financial data extraction engine. Extract all bank transactions from the statement text below into a clean JSON array.

Available Categories:
- Income: ${incomeList}
- Expense: ${expenseList}

EXTRACTION RULES:
1. ONLY extract genuine debit/credit transactions.
2. Extract EVERY single transaction row without skipping, truncating, or summarizing any transactions.
3. For each transaction:
   - "date": Standardized date in "YYYY-MM-DD" format.
   - "name": Clean description / payee / merchant (e.g. "OWealth Withdrawal", "POS Purchase", "Transfer to John Doe").
   - "amount": Exact amount as a positive number (e.g. 14202.00, 5000.00).
   - "type": "income" (credits, deposits) OR "expense" (debits, payments, withdrawals).
   - "category": Best matching category from the list above.

4. Output ONLY a valid JSON array containing ALL extracted transaction objects.

Example:
[
  { "date": "2026-05-08", "name": "OWealth Withdrawal", "amount": 14202.00, "type": "expense", "category": "Transfers Out" },
  { "date": "2026-05-10", "name": "Transfer from John Doe", "amount": 250000.00, "type": "income", "category": "Transfers In" }
]

BANK STATEMENT TEXT:
---
${rawText}
---

Output JSON array:`;
}

// ─── AI API Calls ──────────────────────────────────────────────────────────────

async function callOpenAI(apiKey: string, prompt: string, model?: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "You are a specialized financial data extraction assistant. You always respond with a valid JSON array of transactions.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0,
      max_tokens: 8192,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`OpenAI error ${res.status}: ${(err as { error?: { message?: string } }).error?.message ?? res.statusText}`);
  }

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0]?.message?.content ?? "";
}

async function callGemini(apiKey: string, prompt: string, model?: string): Promise<string> {
  const modelsToTry = [
    model || "gemini-2.0-flash",
    "gemini-1.5-flash",
    "gemini-2.0-flash-lite",
  ].filter(Boolean) as string[];

  const uniqueModels = Array.from(new Set(modelsToTry));
  let lastError: Error | null = null;

  for (const m of uniqueModels) {
    try {
      // 1. Try with responseMimeType
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: prompt }],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              maxOutputTokens: 8192,
            },
          }),
        },
      );

      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        if (text) return text;
      }

      // 2. Try without responseMimeType
      const fallbackRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: prompt }],
              },
            ],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 8192,
            },
          }),
        },
      );

      if (fallbackRes.ok) {
        const data = await fallbackRes.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        if (text) return text;
      } else {
        const err = await fallbackRes.json().catch(() => ({}));
        const msg = (err as any)?.error?.message ?? fallbackRes.statusText;
        lastError = new Error(`Google Gemini (${m}) error ${fallbackRes.status}: ${msg}`);
      }
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
    }
  }

  throw lastError || new Error("Google Gemini API failed to respond.");
}

async function callAnthropic(apiKey: string, prompt: string, model?: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
      "dangerously-allow-browser": "true",
    },
    body: JSON.stringify({
      model: model || "claude-3-5-sonnet-latest",
      max_tokens: 8192,
      system: "You are a financial data extraction engine. You MUST output ONLY a valid JSON array of extracted transactions matching the requested schema.",
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Anthropic error ${res.status}: ${(err as { error?: { message?: string } }).error?.message ?? res.statusText}`);
  }

  const data = (await res.json()) as {
    content: Array<{ text: string }>;
  };
  return data.content[0]?.text ?? "";
}

async function callGrok(apiKey: string, prompt: string, model?: string): Promise<string> {
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: model || "grok-2-latest",
      messages: [
        {
          role: "system",
          content: "You are a specialized financial data extraction assistant. You always respond with a valid JSON array of transactions.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0,
      max_tokens: 8192,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`xAI error ${res.status}: ${(err as { error?: { message?: string } }).error?.message ?? res.statusText}`);
  }

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0]?.message?.content ?? "";
}

async function callGroq(apiKey: string, prompt: string, model?: string): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: model || "llama-3.3-70b-versatile",
      messages: [
        {
          role: "system",
          content: "You are a financial data extraction assistant. Output ONLY a valid JSON array of transactions without markdown fences. Include all valid rows.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0,
      max_tokens: 8192,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => res.statusText);
    let errMsg: string;
    try {
      const parsed = JSON.parse(errBody);
      errMsg = parsed?.error?.message ?? parsed?.message ?? errBody;
    } catch {
      errMsg = errBody;
    }
    throw new Error(`Groq error ${res.status}: ${errMsg}`);
  }

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0]?.message?.content ?? "";
}

// ─── Post-Processing Sanitizer & JSON / CSV Extraction ────────────────────────

const NOISE_HEADER_REGEX = /\b(generated on|wallet account|account period|opening balance|closing balance|statement period|account number|account name|page \d+ of \d+|total debit|total credit|balance after|time value date|transaction summary|disclaimer|customer support|transaction type|trans id)\b/i;

const MONTH_NAMES = new Set([
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
  "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december",
  "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
]);

function cleanMerchantName(rawName: string): string {
  return rawName
    .replace(/^[:\-\s]+|[:\-\s]+$/g, "")
    .replace(/^::[a-zA-Z]{3}/i, "") // strip '::Jan', '::Feb', etc.
    .replace(/--Mobile.*$/i, "")     // strip trailing '--Mobile 34...'
    .replace(/\b0\.00 Mobile\b/gi, "")
    .replace(/\b(CR|DR|CREDIT|DEBIT)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidTransaction(date: string, name: string, amount: number): boolean {
  if (!date || !name || isNaN(amount) || amount <= 0) return false;
  
  // Date must match YYYY-MM-DD within realistic range (2000 - 2099)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const year = parseInt(date.slice(0, 4), 10);
  if (year < 2000 || year > 2099) return false;

  const trimmedName = name.trim().toLowerCase();

  // Reject if description is just a month name (e.g. "May", "Jun", "Mayo")
  if (MONTH_NAMES.has(trimmedName)) return false;

  // Reject if description is too short or pure symbols/numbers
  if (trimmedName.length < 2 || /^[^a-zA-Z0-9]+$/.test(trimmedName) || /^\d+$/.test(trimmedName)) return false;

  // Reject pure metadata / noise headers
  if (NOISE_HEADER_REGEX.test(name) && trimmedName.length < 15) return false;

  return true;
}

export function extractCsv(raw: string): ImportedTransaction[] {
  if (!raw || !raw.trim()) return [];

  const stripped = raw
    .replace(/```json\s*/gi, "")
    .replace(/```csv\s*/gi, "")
    .replace(/```text\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  const transactions: ImportedTransaction[] = [];

  const parseItem = (item: any): ImportedTransaction | null => {
    if (!item || typeof item !== "object") return null;
    const rawDate = item.date || item.Date || item.transaction_date || item.TransactionDate || "";
    const date = parseDate(rawDate) || (typeof rawDate === "string" && rawDate.match(/^\d{4}-\d{2}-\d{2}$/) ? rawDate : "");
    const rawName = item.name || item.description || item.Merchant || item.merchant || item.Description || item.narration || "";
    const name = cleanMerchantName(String(rawName));
    
    const rawAmount = item.amount ?? item.Amount ?? item.debit ?? item.credit ?? 0;
    const amount = Math.abs(Number(String(rawAmount).replace(/[^0-9.-]+/g, "")));
    
    let rawType = String(item.type || item.Type || "").toLowerCase();
    if (!rawType) {
      if (item.credit !== undefined && Number(item.credit) > 0) rawType = "income";
      else rawType = "expense";
    }
    const type: TxType = (rawType === "income" || rawType === "credit" || rawType === "deposit" || rawType === "cr") ? "income" : "expense";
    const category = item.category || item.Category || (type === "income" ? "Other Income" : "Other Miscellaneous");

    if (isValidTransaction(date, name, amount)) {
      return { type, date, name, category, amount, vat: false };
    }
    return null;
  };

  // 1. Try parsing full JSON array
  try {
    const firstBracket = stripped.indexOf("[");
    const lastBracket = stripped.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1) {
      const jsonStr = stripped.slice(firstBracket, lastBracket + 1);
      const parsed = JSON.parse(jsonStr);
      const items = Array.isArray(parsed) ? parsed : (parsed.transactions || parsed.rows || parsed.data || []);
      if (Array.isArray(items)) {
        for (const it of items) {
          const tx = parseItem(it);
          if (tx) transactions.push(tx);
        }
      }
    }
  } catch {
    // Continue to fallback object stream
  }

  // 2. Resilient JSON stream regex parser (recovers individual objects if array was truncated)
  if (transactions.length === 0) {
    const objectMatches = stripped.match(/\{[^{}]*"(?:date|Date|amount|Amount|name|description)"[^{}]*\}/g) || [];
    for (const objStr of objectMatches) {
      try {
        const obj = JSON.parse(objStr);
        const tx = parseItem(obj);
        if (tx) transactions.push(tx);
      } catch {
        // ignore malformed fragment
      }
    }
  }

  if (transactions.length > 0) return transactions;

  // 3. Line-by-line fallback parsing (pipe, tab, or comma separated)
  const lines = stripped.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  for (const line of lines) {
    if (/^\|?[\s\-:|]+\|?$/.test(line)) continue;
    if (NOISE_HEADER_REGEX.test(line)) continue;

    let parts: string[] = [];

    if (line.includes("|")) {
      parts = line.split("|").map((p) => p.trim());
      if (parts[0] === "") parts.shift();
      if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
    } else if (line.includes("\t")) {
      parts = line.split("\t").map((p) => p.trim());
    } else if (line.includes(";")) {
      parts = line.split(";").map((p) => p.trim());
    } else if (line.includes(",")) {
      parts = line.split(",").map((p) => p.trim());
    }

    if (parts.length >= 3) {
      const rawDate = parts[0];
      const date = parseDate(rawDate) || (rawDate.match(/^\d{4}-\d{2}-\d{2}$/) ? rawDate : "");
      const name = cleanMerchantName(parts[1] ? parts[1].replace(/^["']|["']$/g, "").trim() : "");
      const rawAmount = parts[2];
      const amount = Math.abs(Number(String(rawAmount).replace(/[^0-9.-]+/g, "")));
      
      let type: TxType = "expense";
      let category = "Other Miscellaneous";

      if (parts.length >= 4) {
        const tStr = parts[3].toLowerCase();
        if (tStr.includes("income") || tStr.includes("credit") || tStr.includes("cr") || tStr.includes("deposit")) {
          type = "income";
        }
      }
      if (parts.length >= 5) {
        category = parts[4] || (type === "income" ? "Other Income" : "Other Miscellaneous");
      }

      if (isValidTransaction(date, name, amount)) {
        transactions.push({
          type,
          date,
          name,
          category,
          amount,
          vat: false,
        });
      }
    }
  }

  return transactions;
}

/**
 * Helper to call AI functions with automatic rate-limit (HTTP 429) retry backoff.
 */
async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: any) {
      attempt++;
      const msg = String(err?.message || "").toLowerCase();
      const isRateLimit = msg.includes("429") || msg.includes("rate limit") || msg.includes("too many requests");
      if (isRateLimit && attempt <= maxRetries) {
        const waitMs = attempt * 1500;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      throw err;
    }
  }
}

// ─── Main Export ───────────────────────────────────────────────────────────────

export interface ImportOptions {
  apiKey: string;
  provider?: ImportAiProvider;
  model?: string;
  source?: string;
  password?: string;
  incomeCategories?: string[];
  expenseCategories?: string[];
  onProgress?: (percent: number) => void;
}

export async function parseStatementWithAI(
  file: File,
  options: ImportOptions,
): Promise<ParseResult> {
  const { apiKey, provider = "auto", model, source = "", password, incomeCategories, expenseCategories, onProgress } = options;

  if (!apiKey.trim()) throw new Error("Please enter your AI API key in Settings → AI Import.");

  const rawText = await extractPdfText(file, password);

  if (!rawText.trim()) {
    throw new Error("Could not extract text from this PDF. It may be a scanned image — AI image parsing is not yet supported.");
  }

  let actualProvider = provider;
  if (actualProvider === "auto") actualProvider = detectProvider(apiKey) as AiProvider;

  // Split text into page chunks
  const pageChunks = rawText.split("\n\n--- Page Break ---\n\n");
  
  // Group pages into concise chunks (~5,000 - 8,000 characters) so AI output never exceeds token bounds
  const chunks: string[] = [];
  let currentChunk = "";
  for (const page of pageChunks) {
    if (!page.trim()) continue;
    if (currentChunk.length + page.length > 6000 && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = page;
    } else {
      currentChunk += (currentChunk ? "\n\n--- Page Break ---\n\n" : "") + page;
    }
  }
  if (currentChunk.trim()) {
    chunks.push(currentChunk);
  }

  // Fallback if raw text was single continuous block
  if (chunks.length === 0 && rawText.trim()) {
    chunks.push(rawText.trim());
  }

  let completedChunks = 0;
  onProgress?.(10); // initial 10% for text extraction

  const batchSize = 2;
  const chunkResults: ImportedTransaction[][] = [];

  const chunkErrors: Error[] = [];

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);
    const batchPromises = batch.map(async (chunk) => {
      const prompt = buildPrompt(chunk, source, incomeCategories, expenseCategories);

      try {
        const aiResponse = await callWithRetry(async () => {
          if (actualProvider === "openai") return callOpenAI(apiKey, prompt, model);
          if (actualProvider === "gemini") return callGemini(apiKey, prompt, model);
          if (actualProvider === "anthropic") return callAnthropic(apiKey, prompt, model);
          if (actualProvider === "groq") return callGroq(apiKey, prompt, model);
          return callGrok(apiKey, prompt, model);
        });

        const rows = extractCsv(aiResponse);
        completedChunks++;
        onProgress?.(10 + Math.round((completedChunks / chunks.length) * 90));
        return rows;
      } catch (chunkErr: any) {
        console.warn("[parseStatementWithAI] Chunk extraction error:", chunkErr);
        chunkErrors.push(chunkErr instanceof Error ? chunkErr : new Error(String(chunkErr)));
        completedChunks++;
        onProgress?.(10 + Math.round((completedChunks / chunks.length) * 90));
        return [];
      }
    });

    const results = await Promise.all(batchPromises);
    chunkResults.push(...results);

    if (i + batchSize < chunks.length) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  const allRows = chunkResults.flat();

  // If AI extraction failed on all chunks and produced 0 rows, throw the real AI error
  if (allRows.length === 0 && chunkErrors.length > 0) {
    throw chunkErrors[0];
  }

  return {
    transactions: allRows,
    rawText,
    provider: actualProvider,
  };
}
