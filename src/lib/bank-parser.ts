import type { TxType } from "./budget-store";

// ---------------------------------------------------------------------------
// Password-protected PDF sentinel
// ---------------------------------------------------------------------------

/** Thrown when pdfjs detects a password-protected PDF. */
export class PdfPasswordRequired extends Error {
  /** true = wrong password was supplied; false = no password was supplied */
  readonly isIncorrect: boolean;
  constructor(isIncorrect = false) {
    super(
      isIncorrect
        ? "Incorrect PDF password. Please try again."
        : "This PDF is password protected. Enter the password to open it.",
    );
    this.name = "PdfPasswordRequired";
    this.isIncorrect = isIncorrect;
  }
}

export interface RawRow {
  date: string;
  description: string;
  /** Positive number or null */
  debit: number | null;
  /** Positive number or null */
  credit: number | null;
  category?: string;
}

export interface ParsedStatement {
  rows: RawRow[];
  /** warnings / info for the user */
  notices: string[];
}

// ---------------------------------------------------------------------------
// Column-name fuzzy matching
// ---------------------------------------------------------------------------

const DATE_SYNONYMS = ["date", "trans date", "transaction date", "value date", "posting date", "trx date"];
const DESC_SYNONYMS = ["description", "narration", "details", "particulars", "memo", "remarks", "reference", "transaction description", "beneficiary"];
const DEBIT_SYNONYMS = ["debit", "withdrawal", "withdrawals", "debit amount", "money out", "payment", "dr"];
const CREDIT_SYNONYMS = ["credit", "deposit", "deposits", "credit amount", "money in", "receipt", "cr"];

const MONTHS_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
  january: "01", february: "02", march: "03", april: "04", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  ene: "01", abr: "04", ago: "08", dic: "12",
  enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06",
  julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12",
};

function findCol(headers: string[], synonyms: string[]): string | null {
  for (const h of headers) {
    if (synonyms.some((s) => h.toLowerCase().trim() === s)) return h;
  }
  for (const h of headers) {
    if (synonyms.some((s) => h.toLowerCase().includes(s))) return h;
  }
  return null;
}

function parseAmount(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = typeof val === "number" ? val : parseFloat(String(val).replace(/[^0-9.\-]/g, ""));
  if (isNaN(n) || n === 0) return null;
  return Math.abs(n);
}

export function parseDate(val: unknown, XLSXInstance?: any): string {
  if (val === null || val === undefined) return "";

  // Excel serial number
  if (typeof val === "number" && XLSXInstance) {
    const d = XLSXInstance.SSF.parse_date_code(val);
    if (d) {
      const mm = String(d.m).padStart(2, "0");
      const dd = String(d.d).padStart(2, "0");
      return `${d.y}-${mm}-${dd}`;
    }
  }

  const s = String(val).trim();
  if (!s) return "";

  // Strip trailing time e.g. "08-May-2026 14:34:02" -> "08-May-2026"
  const cleanStr = s.replace(/[\s,T]+\d{1,2}:\d{2}(:\d{2})?.*$/, "").trim();

  // Already ISO (YYYY-MM-DD)
  if (/^\d{4}-\d{2}-\d{2}/.test(cleanStr)) return cleanStr.slice(0, 10);

  // DD-MMM-YYYY or DD/MMM/YYYY or DD MMM YYYY (e.g. 15 Jan 2024 or 15-JAN-2024 or 08-May-2026)
  const dmyText = cleanStr.match(/^(\d{1,2})[\s\/\-\.]([a-zA-Z]{3,9})[\s\/\-\.](\d{2,4})$/);
  if (dmyText) {
    const [, d, mStr, y] = dmyText;
    const m = MONTHS_MAP[mStr.toLowerCase()];
    if (m) {
      const year = y.length === 2 ? `20${y}` : y;
      return `${year}-${m}-${d.padStart(2, "0")}`;
    }
  }

  // MMM DD, YYYY or MMM DD YYYY (e.g. Jan 15, 2024)
  const mdyText = cleanStr.match(/^([a-zA-Z]{3,9})[\s\/\-\.](\d{1,2}),?[\s\/\-\.](\d{2,4})$/);
  if (mdyText) {
    const [, mStr, d, y] = mdyText;
    const m = MONTHS_MAP[mStr.toLowerCase()];
    if (m) {
      const year = y.length === 2 ? `20${y}` : y;
      return `${year}-${m}-${d.padStart(2, "0")}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = cleanStr.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const year = y.length === 2 ? `20${y}` : y;
    return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // YYYY/MM/DD
  const ymd = cleanStr.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // Try native Date parse as fallback
  const attempt = new Date(cleanStr);
  if (!isNaN(attempt.getTime())) return attempt.toISOString().slice(0, 10);
  return "";
}

/** Local rule-based categorizer for extracted transaction names */
export function autoCategorizeLocal(name: string, type: TxType): string {
  const n = name.toLowerCase();

  if (type === "income") {
    if (/salary|payroll|stipend|wages|sueldo|nómina/i.test(n)) return "Salary";
    if (/dividend|yield|payout|dividendo/i.test(n)) return "Dividends";
    if (/interest|interés/i.test(n)) return "Interest Income";
    if (/refund|reimburse|reversal|cashback|reembolso/i.test(n)) return "Gifts";
    if (/freelance|upwork|fiverr|consulting/i.test(n)) return "Freelance/Consulting Income";
    return "Transfers In";
  }

  // Expenses
  if (/uber|bolt|taxify|lyft|ride|cab|transport|train|flight|air|gasolina|peaje/i.test(n)) return "Transport/Uber";
  if (/supermarket|grocery|groceries|walmart|costco|aldi|shoprite|supermercado|alimentos/i.test(n)) return "Groceries";
  if (/restaurant|cafe|coffee|starbucks|mcdonald|kfc|domino|pizza|food|dining|restaurante|bar/i.test(n)) return "Dining Out";
  if (/netflix|spotify|apple|google|youtube|prime|subscription|suscripción/i.test(n)) return "Subscriptions";
  if (/electric|water|power|utility|gas|luz|agua|electricidad/i.test(n)) return "Utilities";
  if (/mtn|airtel|glo|9mobile|vodafone|verizon|at&t|t-mobile|data|airtime|recarga|móvil|teléfono/i.test(n)) return "Phone";
  if (/rent|mortgage|landlord|alquiler|hipoteca/i.test(n)) return "Rent/Mortgage";
  if (/atm|cash|withdrawal|cajero|efectivo/i.test(n)) return "ATM Withdrawal";
  if (/fee|charge|commission|comisión|cargo|mantenimiento/i.test(n)) return "Bank Charges";
  if (/pharmacy|hospital|clinic|doctor|health|farmacia|médico|salud/i.test(n)) return "Medical Bills";
  if (/transfer|owealth|trf|envío|transferencia/i.test(n)) return "Transfers Out";
  return "Other Miscellaneous";
}

// ---------------------------------------------------------------------------
// XLSX parser
// ---------------------------------------------------------------------------

export async function parseXlsx(file: File): Promise<ParsedStatement> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: false });
  const notices: string[] = [];

  let bestSheet: any = null;
  let bestLen = 0;
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { raw: true });
    if (rows.length > bestLen) { bestLen = rows.length; bestSheet = wb.Sheets[name]; }
  }
  if (!bestSheet) return { rows: [], notices: ["Could not read any sheet from the file."] };

  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(bestSheet, { raw: true });
  if (raw.length === 0) return { rows: [], notices: ["The spreadsheet appears to be empty."] };

  const headers = Object.keys(raw[0]);
  const dateCol = findCol(headers, DATE_SYNONYMS);
  const descCol = findCol(headers, DESC_SYNONYMS);
  const debitCol = findCol(headers, DEBIT_SYNONYMS);
  const creditCol = findCol(headers, CREDIT_SYNONYMS);

  if (!dateCol) notices.push("Could not auto-detect a Date column — dates left blank.");
  if (!descCol) notices.push("Could not auto-detect a Description column.");
  if (!debitCol && !creditCol) notices.push("Could not detect Debit or Credit columns. All amounts set to 0.");

  const rows: RawRow[] = raw
    .map((r): RawRow => {
      const d = debitCol ? parseAmount(r[debitCol]) : null;
      const c = creditCol ? parseAmount(r[creditCol]) : null;
      const description = descCol ? String(r[descCol] ?? "").trim() : "";
      const type: TxType = (c !== null && (d === null || c >= d)) ? "income" : "expense";
      return {
        date: dateCol ? parseDate(r[dateCol], XLSX) : "",
        description,
        debit: d,
        credit: c,
        category: autoCategorizeLocal(description, type),
      };
    })
    .filter((r) => r.description || r.debit !== null || r.credit !== null);

  return { rows, notices };
}

// ---------------------------------------------------------------------------
// PDF Parsing via pdfjs-dist
// ---------------------------------------------------------------------------

export async function parsePdf(file: File, password?: string): Promise<ParsedStatement> {
  const notices: string[] = [];
  const buffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(buffer);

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

  // Y-coordinate baseline continuous proximity clustering
  const extractLinesFromPdf = async (tolerance: number, sequential = false): Promise<string[]> => {
    const pageLines: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();

      if (sequential) {
        let currentLine = "";
        let lastY: number | null = null;
        for (const item of content.items) {
          if (!("str" in item)) continue;
          const transform = (item as any).transform;
          const y = transform ? transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 5) {
            if (currentLine.trim()) pageLines.push(currentLine.trim());
            currentLine = item.str;
          } else {
            currentLine += (currentLine ? " " : "") + item.str;
          }
          if (y !== null) lastY = y;
        }
        if (currentLine.trim()) pageLines.push(currentLine.trim());
      } else {
        interface Frag {
          x: number;
          y: number;
          text: string;
        }
        const frags: Frag[] = [];
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const transform = (item as any).transform;
          const x = transform ? transform[4] : 0;
          const y = transform ? transform[5] : 0;
          frags.push({ x, y, text: item.str.trim() });
        }

        // Sort top-to-bottom by Y (descending), then left-to-right by X (ascending)
        frags.sort((a, b) => b.y - a.y || a.x - b.x);

        interface ClusteredLine {
          baseY: number;
          items: Frag[];
        }
        const clusters: ClusteredLine[] = [];
        for (const f of frags) {
          const matched = clusters.find((c) => Math.abs(c.baseY - f.y) <= tolerance);
          if (matched) {
            matched.items.push(f);
          } else {
            clusters.push({ baseY: f.y, items: [f] });
          }
        }

        // Sort clusters from top of page to bottom
        clusters.sort((a, b) => b.baseY - a.baseY);

        for (const cl of clusters) {
          cl.items.sort((a, b) => a.x - b.x);
          const lineStr = cl.items.map((i) => i.text).join(" ").replace(/\s+/g, " ").trim();
          if (lineStr) pageLines.push(lineStr);
        }
      }
    }
    return pageLines;
  };

  // Date regex supporting DD/MM/YYYY, DD-MMM-YYYY, YYYY-MM-DD, MMM DD YYYY, etc.
  const datePattern = /\b(\d{1,2}[\/\-\.](?:[a-zA-Z]{3,9}|\d{1,2})[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}|[a-zA-Z]{3,9}\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+[a-zA-Z]{3,9},?\s+\d{2,4})\b/i;

  const parseLineRows = (lines: string[]): RawRow[] => {
    const parsedRows: RawRow[] = [];
    const seenRowKeys = new Set<string>();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line.length < 5) continue;

      // Filter out pure standalone page headers / footers
      const isHeaderFooter = /^(statement of account|page \d+ of \d+|account summary|disclaimer|customer support|generated on:)/i.test(line.trim());
      if (isHeaderFooter) continue;

      const dateMatch = line.match(datePattern);
      if (!dateMatch) continue;

      const dateStr = dateMatch[1].trim();
      const date = parseDate(dateStr);
      if (!date || date.length !== 10) continue;

      // Remove date to analyze remaining text for description and numbers
      const dateIdx = line.indexOf(dateMatch[1]);
      let rest = (line.slice(0, dateIdx) + " " + line.slice(dateIdx + dateMatch[1].length)).trim();

      // Strip out timestamps (e.g. 14:34:02) and transaction reference IDs (e.g. 26010103456789)
      rest = rest.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");
      rest = rest.replace(/\b\d{9,35}\b/g, " ");

      // Match monetary amounts (with optional currency symbol, commas, decimals, or plain numbers)
      const rawMatches = rest.match(/(?:[₦$€£]|NGN|USD|EUR|GBP)?\s*[-+]?\d{1,3}(?:,\s*\d{3})*(?:\.\d{1,2})?\s*(?:CR|DR)?|[-+]?\b\d+(?:\.\d{1,2})?\b/gi) || [];

      // Clean & parse amounts (> 0)
      const amounts: Array<{ raw: string; num: number; isCr: boolean; isDr: boolean }> = [];
      for (const m of rawMatches) {
        const cleaned = m.replace(/[₦$€£\s]/gi, "").replace(/NGN|USD|EUR|GBP/gi, "");
        const isCr = /CR|\+/i.test(m);
        const isDr = /DR|\-/i.test(m);
        const numStr = cleaned.replace(/CR|DR/gi, "").replace(/,/g, "");
        const val = parseFloat(numStr);
        // Exclude standalone year numbers (e.g. 2026, 2025) if matched accidentally
        if (!isNaN(val) && val > 0 && !(val >= 2020 && val <= 2035 && !m.includes(".") && !m.includes(","))) {
          amounts.push({ raw: m, num: val, isCr, isDr });
        }
      }

      if (amounts.length === 0) continue;

      // Remove amount strings from rest to form clean description
      let description = rest;
      for (const a of amounts) {
        description = description.replace(a.raw, " ");
      }
      description = description
        .replace(/\b(CR|DR|CREDIT|DEBIT|SUCCESSFUL|FAILED|PENDING)\b/gi, " ")
        .replace(/^[:\-\s]+|[:\-\s]+$/g, "")
        .replace(/^::[a-zA-Z]{3}/i, "")
        .replace(/^[a-zA-Z]{3}(?=[A-Z])/g, "") // remove leading "Jan" in "JanOWealth"
        .replace(/--\s*Mobile.*$/i, "")
        .replace(/\b0\.00 Mobile\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();

      // Ignore if description is empty, month-only, or pure numbers
      if (!description || description.length < 2 || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(description) || /^[\d\s\-_.:]+$/.test(description)) {
        description = "Bank Transaction";
      }

      // Explicit markers
      const isExplicitCredit = /\b(CR|CREDIT|DEPOSIT|RECEIVED|REFUND)\b/i.test(line) || amounts.some((a) => a.isCr);
      const isExplicitDebit = /\b(DR|DEBIT|WITHDRAWAL|PAYMENT|FEE|CHARGE)\b/i.test(line) || amounts.some((a) => a.isDr);

      let debit: number | null = null;
      let credit: number | null = null;

      if (amounts.length >= 3) {
        // Layout: [Debit], [Credit], [Running Balance]
        debit = amounts[0].num > 0 ? amounts[0].num : null;
        credit = amounts[1].num > 0 ? amounts[1].num : null;
      } else if (amounts.length === 2) {
        // Layout: [Tx Amount], [Running Balance]
        const txAmount = amounts[0].num;
        if (isExplicitCredit || (!isExplicitDebit && /deposit|credit|transfer in|salary|payroll/i.test(description))) {
          credit = txAmount;
        } else {
          debit = txAmount;
        }
      } else {
        // Layout: Single Tx Amount
        const txAmount = amounts[0].num;
        if (isExplicitCredit || /deposit|credit|transfer in|salary|payroll|refund/i.test(description)) {
          credit = txAmount;
        } else {
          debit = txAmount;
        }
      }

      const type: TxType = (credit !== null && (debit === null || credit >= debit)) ? "income" : "expense";
      const finalAmount = (type === "income" ? credit : debit) || amounts[0].num;

      parsedRows.push({
        date,
        description: description || "Bank Transaction",
        debit: type === "expense" ? finalAmount : null,
        credit: type === "income" ? finalAmount : null,
        category: autoCategorizeLocal(description, type),
      });
    }

    return parsedRows;
  };

  // Try Pass 1 (Tolerance 2.5px — exact baseline alignment)
  let pageLines = await extractLinesFromPdf(2.5, false);
  let rows = parseLineRows(pageLines);

  // Try Pass 2 (Tolerance 5.0px) if Pass 1 found 0 rows
  if (rows.length === 0) {
    pageLines = await extractLinesFromPdf(5.0, false);
    rows = parseLineRows(pageLines);
  }

  // Try Pass 3 (Sequential Stream) if Pass 2 found 0 rows
  if (rows.length === 0) {
    pageLines = await extractLinesFromPdf(0, true);
    rows = parseLineRows(pageLines);
  }

  if (rows.length === 0) {
    notices.push(
      "Could not automatically detect transactions in this PDF. Your bank PDF may be scanned/image-based, or use a complex multi-column layout.",
    );
  }

  return { rows, notices };
}

// ---------------------------------------------------------------------------
// Unified entry point
// ---------------------------------------------------------------------------

export async function parseStatement(file: File, password?: string): Promise<ParsedStatement> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return parsePdf(file, password);
  if (ext === "xlsx" || ext === "xls") return parseXlsx(file);
  return {
    rows: [],
    notices: [`Unsupported file type ".${ext}". Please upload a .xlsx or .pdf file.`],
  };
}

/** Derive transaction type from debit/credit values */
export function rowToType(row: RawRow): TxType {
  if (row.credit !== null && (row.debit === null || row.credit >= row.debit)) return "income";
  return "expense";
}

/** Get the effective amount from a row */
export function rowAmount(row: RawRow): number {
  if (row.credit !== null && row.debit === null) return row.credit;
  if (row.debit !== null && row.credit === null) return row.debit;
  if (row.credit !== null && row.debit !== null) {
    return Math.max(row.credit, row.debit);
  }
  return 0;
}
