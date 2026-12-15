/**
 * ai-receipt.ts
 * Multi-provider AI Vision Receipt Scanner.
 * Supports client-side Canvas image resizing, PDF receipt rendering,
 * and vision OCR via Google Gemini, OpenAI, and Anthropic Claude.
 */

import { detectProvider, type AiProvider } from "./ai-import";
import type { ParsedShareTransaction } from "./share-intent";
import { resolveBestCategory } from "./ai-voice";
import { getAiLanguageInstruction } from "./i18n";
import { getBudgetState } from "./budget-store";

// ─── Image & PDF Preprocessing ────────────────────────────────────────────────

async function renderPdfPageToCanvas(file: File): Promise<{ base64: string; mimeType: string }> {
  const buffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(buffer);

  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const pdf = await pdfjsLib.getDocument({ data: uint8 }).promise;
  if (pdf.numPages === 0) {
    throw new Error("PDF document contains no pages.");
  }

  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1.5 });

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not initialize Canvas context for PDF rendering.");

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  await page.render({ canvasContext: context, viewport, canvas } as any).promise;

  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const base64 = dataUrl.split(",")[1];
  return { base64, mimeType: "image/jpeg" };
}

export async function processReceiptFile(
  file: File,
  maxDimension = 1200,
  quality = 0.8,
): Promise<{ base64: string; mimeType: string }> {
  // Handle PDF receipts
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    return renderPdfPageToCanvas(file);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read receipt file"));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Failed to render receipt image in browser canvas"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          // Fallback to uncompressed Base64 if 2D context fails
          const result = e.target?.result as string;
          const base64 = result.split(",")[1];
          return resolve({ base64, mimeType: file.type || "image/jpeg" });
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = dataUrl.split(",")[1];
        resolve({ base64, mimeType: "image/jpeg" });
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

// ─── Multi-Provider API Calls ────────────────────────────────────────────────

async function callGeminiVision(apiKey: string, prompt: string, base64: string, mimeType: string): Promise<string> {
  const tryEndpoint = async (model: string) => {
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "Return ONLY raw JSON matching the prompt schema. No markdown code fences." }] },
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      },
    );
  };

  let res = await tryEndpoint("gemini-2.0-flash");
  if (!res.ok) {
    res = await tryEndpoint("gemini-1.5-flash");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini Vision error: ${(err as any)?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

async function callOpenAIVision(apiKey: string, prompt: string, base64: string, mimeType: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      messages: [
        {
          role: "system",
          content: "You are a precise receipt data extraction assistant. Respond with ONLY valid JSON.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${base64}`,
                detail: "high",
              },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`OpenAI Vision error: ${(err as any)?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callAnthropicVision(apiKey: string, prompt: string, base64: string, mimeType: string): Promise<string> {
  const validMime = (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mimeType)
    ? mimeType
    : "image/jpeg") as "image/jpeg" | "image/png" | "image/webp" | "image/gif";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: validMime,
                data: base64,
              },
            },
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Anthropic Vision error: ${(err as any)?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data.content?.[0]?.text || "";
}

// ─── Data Extraction & Parsing ───────────────────────────────────────────────

function cleanAndParseReceiptJson(
  rawText: string,
  incomeCategories: string[],
  expenseCategories: string[],
): ParsedShareTransaction {
  let clean = rawText.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();

  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("No JSON object found in AI vision response.");
  }
  clean = clean.slice(start, end + 1);

  let rawObj: any;
  try {
    rawObj = JSON.parse(clean);
  } catch {
    throw new Error("AI returned malformed JSON data. Please fill manually.");
  }

  // Parse amount carefully (handling strings with currency symbols or commas)
  let amountNum = 0;
  if (typeof rawObj.amount === "number") {
    amountNum = Math.abs(rawObj.amount);
  } else if (typeof rawObj.amount === "string") {
    let sanitizedStr = rawObj.amount.replace(/\s/g, "");
    if (/^\d+,\d{2}$/.test(sanitizedStr)) {
      sanitizedStr = sanitizedStr.replace(",", ".");
    }
    sanitizedStr = sanitizedStr.replace(/[^0-9.]/g, "");
    amountNum = Math.abs(parseFloat(sanitizedStr)) || 0;
  }

  if (!amountNum || isNaN(amountNum)) {
    throw new Error("Could not identify transaction total amount from receipt.");
  }

  // Normalize date format
  let dateStr = String(rawObj.date || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    dateStr = new Date().toISOString().slice(0, 10);
  }

  // Normalize transaction type
  const type = rawObj.type === "income" ? "income" : "expense";

  // Merchant name
  const name = String(rawObj.name || "Unknown Merchant").trim();

  // Match category
  const list = type === "income" ? incomeCategories : expenseCategories;
  const rawCat = String(rawObj.category || "").trim();
  const category = resolveBestCategory(
    rawCat,
    `${name} ${rawObj.notes || ""}`,
    list,
    type === "income" ? "Other Income" : "Uncategorised"
  );

  const appLanguage = getBudgetState().appLanguage || "en-US";
  const notesMap: Record<string, string> = {
    "en-US": "Scanned from receipt image",
    "es-ES": "Escaneado desde imagen de recibo",
    "fr-FR": "Numérisé depuis une image de reçu",
    "de-DE": "Aus Belegbild gescannt",
    "pt-BR": "Digitalizado a partir de imagem do recibo",
    "yo-NG": "Ti a wo lati aworan gba owo",
    "ha-NG": "An dauko daga hoton karbar kudi",
    "ig-NG": "Escanụ site na ihe oyiyi risiiti",
    "ar-SA": "تم مسحه من صورة الإيصال",
    "zh-CN": "从收据图片扫描",
  };
  const notes = notesMap[appLanguage] || notesMap["en-US"];

  return {
    type,
    date: dateStr,
    name,
    category,
    amount: amountNum,
    notes,
  };
}

// ─── Main Receipt Parsing Export ──────────────────────────────────────────────

export async function parseReceiptWithAI(
  file: File,
  apiKey: string,
  incomeCategories: string[],
  expenseCategories: string[],
): Promise<ParsedShareTransaction> {
  if (!apiKey || !apiKey.trim()) {
    throw new Error("No AI API key configured. Please add one in Settings → AI.");
  }

  const provider = detectProvider(apiKey);
  if (provider === "unknown" || provider === "grok" || provider === "groq") {
    throw new Error(
      "Receipt Vision OCR requires a Google Gemini, OpenAI, or Anthropic API key. Please configure one in Settings → AI.",
    );
  }

  const { base64, mimeType } = await processReceiptFile(file);

  const appLanguage = getBudgetState().appLanguage || "en-US";
  const langInstruction = getAiLanguageInstruction(appLanguage);

  const prompt = `${langInstruction}

Extract transaction details from this receipt or invoice.
Available Categories:
- Income: ${incomeCategories.join(", ")}
- Expense: ${expenseCategories.join(", ")}

Return ONLY valid JSON with this EXACT structure:
{
  "type": "expense",
  "date": "YYYY-MM-DD",
  "name": "Merchant / Vendor Name",
  "category": "Best matching category from lists above",
  "amount": 12.50
}

Rules:
1. "amount": Extract the final GRAND TOTAL paid (after taxes, tips, discounts). Must be a positive number.
2. "date": Must be in YYYY-MM-DD format. Use recent logical date or today if missing.
3. "name": Merchant, business, or recipient name cleaned up for display.
4. "type": Use "expense" for money spent, or "income" for refunds/received payments.
5. Return ONLY the raw JSON string. No markdown block wrapper.`;

  let responseText = "";
  if (provider === "gemini") {
    responseText = await callGeminiVision(apiKey, prompt, base64, mimeType);
  } else if (provider === "openai") {
    responseText = await callOpenAIVision(apiKey, prompt, base64, mimeType);
  } else if (provider === "anthropic") {
    responseText = await callAnthropicVision(apiKey, prompt, base64, mimeType);
  }

  return cleanAndParseReceiptJson(responseText, incomeCategories, expenseCategories);
}

// ─── Mode Dispatcher Export ──────────────────────────────────────────────────

export type ReceiptScanMode = "off" | "local" | "hybrid" | "always";

export async function parseReceiptWithMode(
  file: File,
  mode: ReceiptScanMode,
  apiKey: string | undefined,
  incomeCategories: string[],
  expenseCategories: string[],
  onProgress?: (statusMsg: string) => void,
): Promise<ParsedShareTransaction> {
  if (mode === "off") {
    throw new Error("Receipt scanning is turned off in Settings → AI.");
  }

  const { parseReceiptLocally } = await import("./local-receipt-ocr");

  // Local only mode
  if (mode === "local") {
    const localResult = await parseReceiptLocally(file, incomeCategories, expenseCategories, onProgress);
    if (localResult) return localResult;
    throw new Error("Could not read receipt data offline. Ensure receipt text is clear or switch mode to Hybrid in Settings.");
  }

  // Hybrid mode: try local first, fall back to AI
  if (mode === "hybrid") {
    try {
      const localResult = await parseReceiptLocally(file, incomeCategories, expenseCategories, onProgress);
      if (localResult && localResult.amount > 0 && localResult.name) {
        return localResult;
      }
    } catch {
      // Local extraction failed, proceed to AI fallback if key exists
    }

    if (!apiKey || !apiKey.trim()) {
      throw new Error("Offline OCR could not read all details. Please configure an AI API key in Settings for AI fallback.");
    }

    onProgress?.("Refining with Cloud AI Vision...");
    return parseReceiptWithAI(file, apiKey, incomeCategories, expenseCategories);
  }

  // Always AI mode
  if (!apiKey || !apiKey.trim()) {
    throw new Error("Please configure an AI API key in Settings → AI.");
  }

  onProgress?.("Scanning receipt with AI Vision...");
  return parseReceiptWithAI(file, apiKey, incomeCategories, expenseCategories);
}
