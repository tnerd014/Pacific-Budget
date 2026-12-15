/**
 * local-receipt-ocr.ts
 * 100% Offline Local Receipt OCR Engine.
 * Features image contrast binarization, PDF text parsing via pdfjs-dist,
 * multi-pass date parsing, and a 4-Tier self-learning Category Criteria Matching Engine.
 */

import type { ParsedShareTransaction } from "./share-intent";

// ─── Image Preprocessing (Binarization & Contrast Enhancement) ───────────────

// ─── Image Preprocessing (Binarization & Contrast Enhancement) ───────────────

async function preprocessImageForOcr(input: File | string, maxDimension = 1500): Promise<string> {
  return new Promise((resolve) => {
    const processDataUrl = (dataUrl: string) => {
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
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
        if (!ctx) return resolve(dataUrl);

        ctx.drawImage(img, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;

        // Apply Grayscale + Contrast Binarization
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const binarized = gray > 140 ? 255 : gray < 90 ? 0 : Math.round(gray * 0.9);
          data[i] = binarized;
          data[i + 1] = binarized;
          data[i + 2] = binarized;
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = dataUrl;
    };

    if (typeof input === "string") {
      const dataUrl = input.startsWith("data:") ? input : `data:image/jpeg;base64,${input}`;
      processDataUrl(dataUrl);
    } else {
      const reader = new FileReader();
      reader.onerror = () => resolve(URL.createObjectURL(input));
      reader.onload = (e) => {
        processDataUrl(e.target?.result as string);
      };
      reader.readAsDataURL(input);
    }
  });
}

// ─── PDF Text Extraction ──────────────────────────────────────────────────────

async function extractPdfTextContent(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(buffer);

  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const pdf = await pdfjsLib.getDocument({ data: uint8 }).promise;
  const pageTexts: string[] = [];

  for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item: any) => ("str" in item ? item.str : ""))
      .join(" ");
    pageTexts.push(text);
  }

  return pageTexts.join("\n");
}

// ─── Image Text Extraction (Tesseract.js) ─────────────────────────────────────

async function extractImageTextContent(
  input: File | string,
  onProgress?: (progressMsg: string) => void,
): Promise<string> {
  onProgress?.("Enhancing image contrast for OCR...");
  const processedImage = await preprocessImageForOcr(input);

  onProgress?.("Loading local OCR engine...");
  const { createWorker } = await import("tesseract.js");

  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text") {
        const pct = Math.round((m.progress || 0) * 100);
        onProgress?.(`Recognizing text (${pct}%)...`);
      }
    },
  });

  try {
    const { data } = await worker.recognize(processedImage);
    await worker.terminate();
    return data.text || "";
  } catch (err) {
    await worker.terminate();
    throw new Error(err instanceof Error ? err.message : "Failed to run local OCR on image");
  }
}

/**
 * Extracts OCR text from a base64 or data URL image using on-device Tesseract.js.
 */
export async function extractImageTextFromBase64(
  base64OrDataUrl: string,
  mimeType = "image/jpeg",
  onProgress?: (progressMsg: string) => void,
): Promise<string> {
  const dataUrl = base64OrDataUrl.startsWith("data:")
    ? base64OrDataUrl
    : `data:${mimeType};base64,${base64OrDataUrl}`;
  return extractImageTextContent(dataUrl, onProgress);
}

// ─── Date Extractor Helper ──────────────────────────────────────────────────

export function extractDateFromText(lines: string[]): string {
  const monthNames: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
    january: "01", february: "02", march: "03", april: "04", june: "06",
    july: "07", august: "08", september: "09", october: "10", november: "11", december: "12"
  };

  const sanitizeYear = (yStr: string): string => {
    if (yStr.length === 4) return yStr;
    const yNum = parseInt(yStr, 10);
    return yNum <= 50 ? `20${yStr.padStart(2, "0")}` : `19${yStr.padStart(2, "0")}`;
  };

  const isValidDateComponents = (yearStr: string, monthStr: string, dayStr: string): boolean => {
    const y = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const d = parseInt(dayStr, 10);
    if (y < 2000 || y > 2035) return false;
    if (m < 1 || m > 12) return false;
    if (d < 1 || d > 31) return false;
    return true;
  };

  const parseDateFromLine = (line: string): string | null => {
    const textMonthMatch = line.match(/\b(\d{1,2})[-\/\s]+([a-zA-Z]{3,9})[-\/\s]+(\d{2,4})\b/i);
    if (textMonthMatch) {
      const [, dStr, mName, yStr] = textMonthMatch;
      const mCode = monthNames[mName.toLowerCase()];
      const y = sanitizeYear(yStr);
      if (mCode && isValidDateComponents(y, mCode, dStr)) {
        return `${y}-${mCode}-${dStr.padStart(2, "0")}`;
      }
    }

    const monthFirstMatch = line.match(/\b([a-zA-Z]{3,9})[-\/\s]+(\d{1,2}),?[-\/\s]+(\d{2,4})\b/i);
    if (monthFirstMatch) {
      const [, mName, dStr, yStr] = monthFirstMatch;
      const mCode = monthNames[mName.toLowerCase()];
      const y = sanitizeYear(yStr);
      if (mCode && isValidDateComponents(y, mCode, dStr)) {
        return `${y}-${mCode}-${dStr.padStart(2, "0")}`;
      }
    }

    const isoMatch = line.match(/\b(20\d{2})[-\/\.](0?[1-9]|1[0-2])[-\/\.](0?[1-9]|[12]\d|3[01])\b/);
    if (isoMatch) {
      const [, y, m, d] = isoMatch;
      if (isValidDateComponents(y, m, d)) {
        return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      }
    }

    const numericMatch = line.match(/\b(\d{1,2})[-\/\.](\d{1,2})[-\/\.](\d{2,4})\b/);
    if (numericMatch) {
      const [, p1, p2, yStr] = numericMatch;
      const y = sanitizeYear(yStr);
      
      let m = p1;
      let d = p2;

      if (parseInt(p1, 10) > 12) {
        d = p1;
        m = p2;
      } else if (parseInt(p2, 10) > 12) {
        d = p2;
        m = p1;
      }

      if (isValidDateComponents(y, m, d)) {
        return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      }
    }

    return null;
  };

  for (const line of lines) {
    if (/\b(date|trans\s*date|time\s*\/\s*date|trx\s*date)\b/i.test(line)) {
      const found = parseDateFromLine(line);
      if (found) return found;
    }
  }

  for (const line of lines.slice(0, 15)) {
    const found = parseDateFromLine(line);
    if (found) return found;
  }

  for (const line of lines) {
    const found = parseDateFromLine(line);
    if (found) return found;
  }

  return new Date().toISOString().slice(0, 10);
}

// ─── Multi-Tier Category Matching Criteria Engine ───────────────────────────

export function matchBestCategory(
  merchantName: string,
  fullText: string,
  categories: string[],
  existingTransactions: Array<{ name: string; category: string }> = [],
): string {
  if (!categories || categories.length === 0) return "Uncategorised";

  const lowerMerchant = merchantName.toLowerCase().trim();
  const lowerText = fullText.toLowerCase();

  // Tier 1: Learn from Past User Transactions (Self-Learning Criteria)
  if (lowerMerchant.length >= 2 && existingTransactions.length > 0) {
    const historicalMatch = existingTransactions.find(
      (tx) => tx.name && tx.name.toLowerCase().trim().includes(lowerMerchant) && categories.includes(tx.category),
    );
    if (historicalMatch) {
      return historicalMatch.category;
    }
  }

  // Tier 2: Category Name Token Matching (Dynamic Stemming)
  for (const cat of categories) {
    const catTokens = cat.toLowerCase().split(/[\s&/,\-_]+/);
    for (const token of catTokens) {
      if (token.length >= 4 && (lowerText.includes(token) || lowerMerchant.includes(token))) {
        return cat;
      }
    }
  }

  // Tier 3: Category Keyword Dictionary Criteria
  const categoryKeywordMap: Record<string, string[]> = {
    groceries: ["grocery", "supermarket", "walmart", "target", "tesco", "aldi", "food", "whole foods", "kroger", "trader joe", "market", "provisions", "bakery", "butcher", "mart", "store"],
    "dining out": ["restaurant", "cafe", "coffee", "starbucks", "dunkin", "mcdonald", "burger", "pizza", "bistro", "bar", "grill", "diner", "eatery", "kitchen", "sushi", "taco", "kfc", "subway", "steak", "lunch", "dinner"],
    fuel: ["fuel", "gas", "shell", "bp", "exxon", "chevron", "petrol", "station", "oil", "mobil", "texaco", "totalenergies", "circle k", "diesel"],
    transport: ["uber", "lyft", "bolt", "grab", "taxi", "cab", "transit", "train", "flight", "airline", "parking", "garage", "bus", "metro", "toll"],
    utilities: ["electric", "electricity", "water", "gas bill", "utility", "power", "telecom", "mobile", "vodafone", "verizon", "at&t", "internet", "broadband"],
    medical: ["pharmacy", "drugstore", "health", "medical", "clinic", "hospital", "doctor", "dental", "cvs", "walgreens", "boots", "medicine", "rx"],
    shopping: ["clothing", "fashion", "shoes", "electronics", "hardware", "home depot", "ikea", "amazon", "store", "shop", "apparel", "retail"],
    entertainment: ["cinema", "movie", "theater", "tickets", "game", "bowling", "concert", "park"],
  };

  for (const cat of categories) {
    const lowerCat = cat.toLowerCase();
    for (const [key, keywords] of Object.entries(categoryKeywordMap)) {
      if (lowerCat.includes(key) || key.includes(lowerCat)) {
        if (keywords.some((kw) => lowerText.includes(kw))) {
          return cat;
        }
      }
    }
  }

  // Fallback: First available user category
  return categories[0] || "Uncategorised";
}

// ─── Heuristic Regex Parser ───────────────────────────────────────────────────

export function parseRawTextToReceiptData(
  rawText: string,
  incomeCategories: string[],
  expenseCategories: string[],
): ParsedShareTransaction | null {
  if (!rawText || !rawText.trim()) return null;

  const lines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return null;

  // 1. Merchant Name Extraction
  const genericSkipKeywords = [
    "receipt",
    "tax invoice",
    "invoice",
    "welcome",
    "thank you",
    "customer copy",
    "merchant copy",
    "tel:",
    "phone:",
    "date:",
    "order #",
    "store #",
    "www.",
    "http",
    ".com",
    "cashier",
  ];

  let name = "";
  for (const line of lines.slice(0, 7)) {
    const lower = line.toLowerCase();
    if (
      line.length >= 2 &&
      !genericSkipKeywords.some((kw) => lower.includes(kw)) &&
      !/^\d{4}[-\/\.]\d{1,2}[-\/\.]\d{1,2}$/.test(line) &&
      !/^\d{1,2}[-\/\.]\d{1,2}[-\/\.]\d{2,4}$/.test(line) &&
      !/^\$?\d+\.\d{2}$/.test(line) &&
      !/^(street|st|road|rd|avenue|ave|blvd|suite|ste|hwy|p\.o\.?\s*box)\b/i.test(line)
    ) {
      name = line.replace(/[^a-zA-Z0-9\s&'-]/g, "").trim();
      if (name.length >= 2) break;
    }
  }

  if (!name) name = lines[0].replace(/[^a-zA-Z0-9\s&'-]/g, "").trim() || "Receipt Merchant";

  // 2. Multi-Pass Robust Date Extraction
  const date = extractDateFromText(lines);

  // 3. Total Amount Extraction
  const ignoreAmountLineRegex = /(?:change\s*due|change\s*given|cash\s*given|tendered|card\s*\*|account\s*#|auth\s*#|ref\s*#|tax\s*id|ein|vat\s*#|phone|tel)/i;
  const totalKeywordRegex = /(?:grand\s*total|total\s*due|amount\s*due|total\s*paid|net\s*amount|total\s*debit|total\s*usd|total\s*eur|total\s*ngn|\btotal\b)\b/i;

  let amount: number | null = null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (ignoreAmountLineRegex.test(line)) continue;

    if (totalKeywordRegex.test(line)) {
      const nums = line.match(/(?:[\$€£₦]?\s*)([0-9]+[.,][0-9]{2})/g);
      if (nums && nums.length > 0) {
        const lastNum = nums[nums.length - 1].replace(/[^0-9.]/g, "").replace(",", ".");
        const val = parseFloat(lastNum);
        if (!isNaN(val) && val > 0 && val < 100000) {
          amount = val;
          break;
        }
      }
    }
  }

  if (amount === null) {
    const candidateAmounts: number[] = [];
    for (const line of lines) {
      if (ignoreAmountLineRegex.test(line)) continue;
      const matches = line.match(/(?:[\$€£₦]?\s*)([0-9]+[.,][0-9]{2})/g);
      if (matches) {
        for (const m of matches) {
          const val = parseFloat(m.replace(/[^0-9.]/g, "").replace(",", "."));
          if (!isNaN(val) && val > 0 && val < 50000) {
            candidateAmounts.push(val);
          }
        }
      }
    }
    if (candidateAmounts.length > 0) {
      amount = Math.max(...candidateAmounts);
    }
  }

  if (amount === null) return null;

  // 4. Multi-Tier Category Criteria Allocation
  const type = "expense";
  const category = matchBestCategory(name, rawText, expenseCategories);

  return {
    type,
    date,
    name,
    category,
    amount,
    notes: "Scanned via local offline OCR",
  };
}

// ─── Main Offline Extractor ───────────────────────────────────────────────────

export async function parseReceiptLocally(
  file: File,
  incomeCategories: string[],
  expenseCategories: string[],
  onProgress?: (msg: string) => void,
): Promise<ParsedShareTransaction | null> {
  let rawText = "";

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    onProgress?.("Extracting PDF text offline...");
    rawText = await extractPdfTextContent(file);
  } else {
    rawText = await extractImageTextContent(file, onProgress);
  }

  return parseRawTextToReceiptData(rawText, incomeCategories, expenseCategories);
}
