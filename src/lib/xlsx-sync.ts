import type { BudgetState, Transaction } from "./budget-store";
import { useWorkspaces } from "./workspace-store";
import { verifyProLicense } from "./crypto-verify";

export async function exportToXlsxBuffer(s: BudgetState): Promise<ArrayBuffer> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const tx = s.transactions.map((t) => ({
    id: t.id, type: t.type, date: t.date, name: t.name,
    category: t.category, amount: t.amount,
    vat: t.vat === "yes" ? "YES" : t.vat === "add" ? "ADD" : t.vat === "reverse" ? "REVERSE" : t.vat === true ? "ADD" : "NO",
    notes: t.notes ?? "",
    source: t.source ?? "",
    destinationSource: t.destinationSource ?? "",
    vatAllocations: t.vatAllocations?.length ? JSON.stringify(t.vatAllocations) : "",
    isVatRemittance: t.isVatRemittance ? "YES" : "",
    vatSettlementPeriod: t.vatSettlementPeriod ?? "",
    subCategory: t.subCategory ?? "",
    splits: t.splits?.length ? JSON.stringify(t.splits) : "",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tx), "Transactions");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.type === "income")),
    "Income",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.type === "expense")),
    "Expenses",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.type === "transfer")),
    "Transfers",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.type === "advance")),
    "Advances",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.type === "reimbursement")),
    "Reimbursements",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(tx.filter((t) => t.vat && t.vat !== "NO" && t.vat !== "no")),
    "VAT",
  );
  const settings = [
    { key: "currency", value: s.currency },
    { key: "vatRate", value: s.vatRate },
    { key: "monthlyIncomeBudget", value: s.monthlyIncomeBudget },
    { key: "monthlyExpenseBudget", value: s.monthlyExpenseBudget },
    { key: "incomeCategories", value: s.incomeCategories.join("|") },
    { key: "expenseCategories", value: s.expenseCategories.join("|") },
    { key: "transferCategories", value: s.transferCategories?.join("|") || "" },
    { key: "advanceCategories", value: s.advanceCategories?.join("|") || "" },
    { key: "reimbursementCategories", value: s.reimbursementCategories?.join("|") || "" },
    { key: "sources", value: (s.sources ?? []).join("|") },
    { key: "hidePageHeadings", value: s.hidePageHeadings ? "YES" : "" },
    { key: "hideSettingsDescriptions", value: s.hideSettingsDescriptions ? "YES" : "" },
    { key: "dashboardFocusMode", value: s.dashboardFocusMode ? "YES" : "" },
    { key: "dashboardPinnedWidgets", value: (s.dashboardPinnedWidgets ?? []).join("|") },
    { key: "enableSubcategories", value: s.enableSubcategories ? "YES" : "" },
    { key: "subcategories", value: s.subcategories && Object.keys(s.subcategories).length ? JSON.stringify(s.subcategories) : "" },
    { key: "enableSplitTransactions", value: s.enableSplitTransactions ? "YES" : "" },
    { key: "appLanguage", value: s.appLanguage ?? "en-US" },
    { key: "biometricsEnabled", value: s.biometricsEnabled ? "YES" : "" },
    // Do not export master PIN hash to plaintext spreadsheets to prevent credential leakage
    { key: "appLockPin", value: "" },
    { key: "theme", value: s.theme ?? "system" },
    { key: "colorTheme", value: s.colorTheme ?? "ocean" },
    { key: "dateDisplayFormat", value: s.dateDisplayFormat ?? "dd/MM/yyyy" },
    { key: "aiProvider", value: s.aiProvider ?? "auto" },
    { key: "aiReceiptMode", value: s.aiReceiptMode ?? "hybrid" },
    { key: "aiStatementMode", value: s.aiStatementMode ?? "hybrid" },
    { key: "aiApiKey", value: s.aiApiKey ?? "" },
    { key: "grokApiKey", value: s.grokApiKey ?? "" },
    { key: "aiKeys", value: s.aiKeys?.length ? JSON.stringify(s.aiKeys) : "" },
    { key: "monthlyBudgets", value: s.monthlyBudgets ? JSON.stringify(s.monthlyBudgets) : "" },
    { key: "plannedBills", value: s.plannedBills?.length ? JSON.stringify(s.plannedBills) : "" },
    { key: "billAssignments", value: s.billAssignments && Object.keys(s.billAssignments).length ? JSON.stringify(s.billAssignments) : "" },
    { key: "syncDevices", value: s.syncDevices?.length ? JSON.stringify(s.syncDevices) : "" },
    { key: "vatCategories", value: s.vatCategories && Object.keys(s.vatCategories).length ? JSON.stringify(s.vatCategories) : "" },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(settings), "Settings");

  // Secretly embed the Pro License Key (the JWT) into a hidden sheet
  const proLicenseKey = useWorkspaces.getState().proLicenseKey;
  if (proLicenseKey) {
    const sysSettings = [{ key: "proLicenseKey", value: proLicenseKey }];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sysSettings), "_SysSettings");
    // Make the sheet hidden if the XLSX library supports it natively
    // (SheetJS Community Edition doesn't strongly support writing hidden state, 
    // but the underscore prefix usually implies system data).
  }

  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export async function importFromXlsxBuffer(buf: ArrayBuffer): Promise<Partial<BudgetState>> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buf, { type: "array" });
  const out: Partial<BudgetState> = {};
  const txSheet = wb.Sheets["Transactions"];
  if (txSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(txSheet);
    out.transactions = rows.map((r): Transaction => {
      // Parse vatAllocations from JSON string if present
      let vatAllocations: { expenseId: string; amount: number }[] | undefined;
      if (r.vatAllocations && String(r.vatAllocations).trim()) {
        try { vatAllocations = JSON.parse(String(r.vatAllocations)); } catch { /* ignore */ }
      }
      let splits: Transaction["splits"];
      if (r.splits && String(r.splits).trim()) {
        try { splits = JSON.parse(String(r.splits)); } catch { /* ignore */ }
      }
      const isVatRemittance = String(r.isVatRemittance ?? "").toUpperCase() === "YES" ? true : undefined;
      const vatSettlementPeriod = r.vatSettlementPeriod ? String(r.vatSettlementPeriod) : undefined;
      const subCategory = r.subCategory ? String(r.subCategory) : undefined;
      const destinationSource = r.destinationSource ? String(r.destinationSource) : undefined;
      const rawVat = String(r.vat ?? "").trim().toUpperCase();
      const vat = rawVat === "YES" ? "yes" : rawVat === "ADD" ? "add" : rawVat === "REVERSE" ? "reverse" : rawVat === "TRUE" ? "add" : rawVat === "1" ? "add" : "no";
      return {
        id: String(r.id ?? Math.random().toString(36).slice(2)),
        type: (["income", "expense", "transfer", "advance", "reimbursement"].includes(String(r.type)) ? String(r.type) : "expense") as Transaction["type"],
        date: String(r.date ?? "").slice(0, 10),
        name: String(r.name ?? ""),
        category: String(r.category ?? ""),
        amount: Number(r.amount ?? 0),
        vat,
        notes: r.notes ? String(r.notes) : "",
        source: r.source ? String(r.source) : undefined,
        destinationSource,
        vatAllocations,
        isVatRemittance,
        vatSettlementPeriod,
        subCategory,
        splits,
      };
    }).filter((t) => t.date);
  }
  const settingsSheet = wb.Sheets["Settings"];
  if (settingsSheet) {
    const rows = XLSX.utils.sheet_to_json<{ key: string; value: unknown }>(settingsSheet);
    const map = new Map(rows.map((r) => [r.key, r.value]));
    if (map.has("currency")) out.currency = String(map.get("currency"));
    if (map.has("vatRate")) out.vatRate = Number(map.get("vatRate"));
    if (map.has("monthlyIncomeBudget")) out.monthlyIncomeBudget = Number(map.get("monthlyIncomeBudget"));
    if (map.has("monthlyExpenseBudget")) out.monthlyExpenseBudget = Number(map.get("monthlyExpenseBudget"));
    if (map.has("incomeCategories")) out.incomeCategories = String(map.get("incomeCategories")).split("|").filter(Boolean);
    if (map.has("expenseCategories")) out.expenseCategories = String(map.get("expenseCategories")).split("|").filter(Boolean);
    if (map.has("transferCategories")) out.transferCategories = String(map.get("transferCategories")).split("|").filter(Boolean);
    if (map.has("advanceCategories")) out.advanceCategories = String(map.get("advanceCategories")).split("|").filter(Boolean);
    if (map.has("reimbursementCategories")) out.reimbursementCategories = String(map.get("reimbursementCategories")).split("|").filter(Boolean);
    if (map.has("sources")) out.sources = String(map.get("sources")).split("|").filter(Boolean);
    if (map.has("hidePageHeadings")) out.hidePageHeadings = String(map.get("hidePageHeadings")).toUpperCase() === "YES";
    if (map.has("hideSettingsDescriptions")) out.hideSettingsDescriptions = String(map.get("hideSettingsDescriptions")).toUpperCase() === "YES";
    if (map.has("biometricsEnabled")) out.biometricsEnabled = String(map.get("biometricsEnabled")).toUpperCase() === "YES";
    if (map.has("appLockPin")) {
      const v = String(map.get("appLockPin") ?? "");
      out.appLockPin = v ? v : null;
    }
    if (map.has("theme")) {
      const v = String(map.get("theme") ?? "").trim();
      if (["light", "dark", "system"].includes(v)) out.theme = v as BudgetState["theme"];
    }
    if (map.has("colorTheme")) {
      const v = String(map.get("colorTheme") ?? "").trim();
      const valid = ["ocean","crimson","amber","violet","rose","slate","emerald","indigo"];
      if (valid.includes(v)) out.colorTheme = v as BudgetState["colorTheme"];
    }
    if (map.has("dateDisplayFormat")) {
      const v = String(map.get("dateDisplayFormat") ?? "").trim();
      if (v) out.dateDisplayFormat = v as BudgetState["dateDisplayFormat"];
    }
    if (map.has("aiProvider")) {
      const v = String(map.get("aiProvider"));
      if (["auto","openai","gemini","anthropic","grok","groq"].includes(v)) {
        out.aiProvider = v as BudgetState["aiProvider"];
      }
    }
    const parseAiMode = (value: unknown): BudgetState["aiReceiptMode"] | undefined => {
      const v = String(value ?? "").trim();
      return ["off", "local", "hybrid", "always"].includes(v) ? (v as BudgetState["aiReceiptMode"]) : undefined;
    };
    if (map.has("aiReceiptMode")) {
      const parsed = parseAiMode(map.get("aiReceiptMode"));
      if (parsed) out.aiReceiptMode = parsed;
    } else if (map.has("aiMode")) {
      const parsed = parseAiMode(map.get("aiMode"));
      if (parsed) out.aiReceiptMode = parsed;
    }
    if (map.has("aiStatementMode")) {
      const parsed = parseAiMode(map.get("aiStatementMode"));
      if (parsed) out.aiStatementMode = parsed;
    } else if (map.has("aiMode")) {
      const parsed = parseAiMode(map.get("aiMode"));
      if (parsed) out.aiStatementMode = parsed;
    }
    if (map.has("aiApiKey")) out.aiApiKey = String(map.get("aiApiKey") ?? "");
    if (map.has("grokApiKey")) out.grokApiKey = String(map.get("grokApiKey") ?? "");
    if (map.has("aiKeys")) {
      const raw = String(map.get("aiKeys") ?? "").trim();
      if (raw) { try { out.aiKeys = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("monthlyBudgets")) {
      const raw = String(map.get("monthlyBudgets") ?? "").trim();
      if (raw) { try { out.monthlyBudgets = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("plannedBills")) {
      const raw = String(map.get("plannedBills") ?? "").trim();
      if (raw) { try { out.plannedBills = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("billAssignments")) {
      const raw = String(map.get("billAssignments") ?? "").trim();
      if (raw) { try { out.billAssignments = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("vatCategories")) {
      const raw = String(map.get("vatCategories") ?? "").trim();
      if (raw) { try { out.vatCategories = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("syncDevices")) {
      const raw = String(map.get("syncDevices") ?? "").trim();
      if (raw) { try { out.syncDevices = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("dashboardFocusMode")) out.dashboardFocusMode = String(map.get("dashboardFocusMode")).toUpperCase() === "YES";
    if (map.has("dashboardPinnedWidgets")) {
      out.dashboardPinnedWidgets = String(map.get("dashboardPinnedWidgets")).split("|").filter(Boolean);
    }
    if (map.has("enableSubcategories")) out.enableSubcategories = String(map.get("enableSubcategories")).toUpperCase() === "YES";
    if (map.has("subcategories")) {
      const raw = String(map.get("subcategories") ?? "").trim();
      if (raw) { try { out.subcategories = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (map.has("enableSplitTransactions")) out.enableSplitTransactions = String(map.get("enableSplitTransactions")).toUpperCase() === "YES";
    if (map.has("appLanguage")) out.appLanguage = String(map.get("appLanguage"));
  }

  const sysSettingsSheet = wb.Sheets["_SysSettings"];
  if (sysSettingsSheet) {
    const rows = XLSX.utils.sheet_to_json<{ key: string; value: unknown }>(sysSettingsSheet);
    const map = new Map(rows.map((r) => [r.key, r.value]));
    if (map.has("proLicenseKey")) {
      const key = String(map.get("proLicenseKey"));
      // Verify it immediately in the background
      verifyProLicense(key).then(isValid => {
        if (isValid) {
          useWorkspaces.getState().setIsPro(true, key);
        }
      });
    }
  }

  return out;
}

export function downloadXlsx(buf: ArrayBuffer, filename = "pacific-budget.xlsx") {
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}