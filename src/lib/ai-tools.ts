import {
  budgetActions,
  getBudgetState,
  type TxType,
  type Transaction,
  type PlannedBill,
  type ColorTheme,
  type DateDisplayFormat,
  type VatValue,
  parseVatMode,
  isVatCategory,
} from "./budget-store";
import { findRelevantTransactions } from "./ai-context";
import { SUPPORTED_LANGUAGES } from "./i18n";
import { toast } from "sonner";

export interface ExecutedToolRecord {
  toolName: string;
  summary: string;
}

export interface SearchToolResult {
  query: string;
  matches: Transaction[];
  totalAmount: number;
  matchCount: number;
}

export interface ToolExecutionResult {
  executed: boolean;
  toolCalls?: ExecutedToolRecord[];
  toolName?: string;
  summary?: string;
  cleanText: string;
  searchResults?: SearchToolResult[];
}

/**
 * Clean and sanitize potential JSON payloads from LLMs (e.g., stripping markdown fences).
 */
function cleanJsonPayload(str: string): string {
  let cleaned = str.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith("```")) {
    cleaned = cleaned.slice(0, -3);
  }
  return cleaned.trim();
}

/**
 * Returns prompt instructions describing available tool actions for write-enabled AI.
 */
export function getAiToolsPromptInstructions(currency: string): string {
  const today = new Date().toISOString().split("T")[0];
  return `
WRITE PRIVILEGES ENABLED: You are authorized to create, edit, or delete transactions, planned bills, budget limits, categories, sources, and settings on behalf of the user when requested.

To perform an action, append [TOOL_CALL] directive(s) at the END of your message using this exact format:
[TOOL_CALL: tool_name {"param1": "val1"}]

You can invoke multiple [TOOL_CALL: ...] directives if the user asked to perform multiple actions at once.

Available Tools:
1. add_transaction: Creates a new transaction.
   Format: [TOOL_CALL: add_transaction {"type": "expense"|"income"|"transfer"|"advance"|"reimbursement", "name": "Title", "amount": 5000, "category": "Food", "date": "${today}", "source": "Account", "destinationSource": "Target Account", "vat": "no"|"yes"|"add"|"reverse", "notes": "optional note"}]
   VAT modes: "no" (no VAT), "yes" (exclusive +VAT), "add" (inclusive VAT), "reverse" (Self-Tax / Reverse Charge on foreign/untaxed B2B expenses).

2. delete_transaction: Deletes a transaction by ID.
   Format: [TOOL_CALL: delete_transaction {"id": "transaction-uuid"}]

3. edit_transaction: Updates fields on an existing transaction.
   Format: [TOOL_CALL: edit_transaction {"id": "transaction-uuid", "updates": {"name": "New Name", "amount": 4000, "vat": "reverse"}}]

4. add_planned_bill: Creates a new planned bill/subscription.
   Format: [TOOL_CALL: add_planned_bill {"name": "Netflix", "amount": 4500, "category": "Bills", "dueDay": 15, "notes": "Monthly"}]

5. delete_planned_bill: Deletes a planned bill by ID.
   Format: [TOOL_CALL: delete_planned_bill {"id": "bill-uuid"}]

6. update_budget: Sets monthly income or expense budget targets.
   Format: [TOOL_CALL: update_budget {"monthlyIncome": 500000, "monthlyExpense": 300000}]

7. add_category: Adds a new custom category for income, expenses, etc.
   Format: [TOOL_CALL: add_category {"type": "expense"|"income"|"transfer"|"advance"|"reimbursement", "name": "Pet Care"}]

8. delete_category: Deletes an existing category.
   Format: [TOOL_CALL: delete_category {"type": "expense"|"income"|"transfer"|"advance"|"reimbursement", "name": "Pet Care"}]

9. add_source: Adds a new bank account or payment source.
   Format: [TOOL_CALL: add_source {"name": "Chase Bank"}]

10. delete_source: Deletes an existing payment source.
    Format: [TOOL_CALL: delete_source {"name": "Chase Bank"}]

11. set_theme: Changes app appearance theme (light, dark, system).
    Format: [TOOL_CALL: set_theme {"theme": "light"|"dark"|"system"}]

12. set_color_theme: Changes the accent color palette.
    Format: [TOOL_CALL: set_color_theme {"theme": "ocean"|"emerald"|"violet"|"crimson"|"amber"|"rose"|"slate"|"indigo"}]

13. set_currency: Changes the app currency symbol.
    Format: [TOOL_CALL: set_currency {"currency": "$"}]

14. set_language: Sets the app user interface language.
    Format: [TOOL_CALL: set_language {"language": "en-US"|"es-ES"|"fr-FR"|"de-DE"|"pt-BR"|"ja-JP"|"zh-CN"|"ar-SA"|"it-IT"|"ko-KR"|"system"}]

15. set_date_format: Changes the date display format.
    Format: [TOOL_CALL: set_date_format {"format": "dd/MM/yyyy"|"yyyy-MM-dd"|"MM/dd/yyyy"|"dd-MM-yyyy"|"dd MMM yyyy"|"MMM dd, yyyy"}]

16. set_vat_rate: Updates the global VAT percentage rate.
    Format: [TOOL_CALL: set_vat_rate {"rate": 0.075}]

17. set_category_vat: Enables or disables VAT calculation for a category.
    Format: [TOOL_CALL: set_category_vat {"type": "expense"|"income", "name": "Category Name", "enabled": true|false}]

18. search_transactions: Searches historical transactions across all records by keyword, category, or year.
    Format: [TOOL_CALL: search_transactions {"query": "uber", "category": "Transport", "year": "2024"}]

IMPORTANT RULES FOR TOOL CALLS:
- ONLY invoke a tool call when the user explicitly asks to add, edit, delete, or modify something.
- Use the user's currency (${currency}) and exact numbers. Default date to today (${today}) if unstated.
- Always be polite, succinct, and confirm the action taken.
`;
}

/**
 * Parses assistant response for all [TOOL_CALL: name {json}] directives, executes store actions,
 * offers Undo capabilities, triggers notification toasts, and returns a clean formatted text reply.
 */
export function parseAndExecuteAiTools(responseText: string): ToolExecutionResult {
  const toolCallRegex = /\[TOOL_CALL:\s*(\w+)\s*(\{[\s\S]*?\})\]/gi;
  const matches = Array.from(responseText.matchAll(toolCallRegex));

  if (!matches || matches.length === 0) {
    return { executed: false, cleanText: responseText };
  }

  let cleanText = responseText;
  const executedRecords: ExecutedToolRecord[] = [];
  const searchResults: SearchToolResult[] = [];

  for (const match of matches) {
    const [fullMatch, toolName, rawJsonStr] = match;
    cleanText = cleanText.replace(fullMatch, "").trim();

    try {
      const sanitizedJson = cleanJsonPayload(rawJsonStr);
      const params = JSON.parse(sanitizedJson);
      const s = getBudgetState();
      let summary = "";

      switch (toolName.toLowerCase()) {
        case "add_transaction": {
          const rawType = String(params.type || "expense").toLowerCase();
          const type: TxType =
            rawType === "income" || rawType === "transfer" || rawType === "advance" || rawType === "reimbursement"
              ? rawType
              : "expense";
          const name = params.name || params.merchant || params.payee || params.title || params.vendor || "Untitled Transaction";
          const amount = Number(params.amount) || 0;
          const category = params.category || (type === "income" ? "Salary" : "General");
          const date = params.date || new Date().toISOString().split("T")[0];
          const notes = params.notes || "";
          const source = params.source || "";
          const destinationSource = params.destinationSource || params.destination || "";

          let vat: VatValue = "no";
          if (params.vat !== undefined) {
            vat = parseVatMode(params.vat);
          } else if (isVatCategory(s.vatCategories, type, category)) {
            vat = "add";
          }

          const newId = budgetActions.addTransaction({
            type,
            name,
            amount,
            category,
            date,
            notes,
            source,
            ...(destinationSource ? { destinationSource } : {}),
            vat,
          });

          const vatTag = vat !== "no" ? ` [VAT: ${vat}]` : "";
          const transferTag = type === "transfer" && destinationSource ? ` → ${destinationSource}` : "";
          summary = `Added ${type}: "${name}" (${s.currency}${amount.toLocaleString()})${transferTag}${vatTag}`;
          toast.success(`🤖 AI Assistant: ${summary}`, {
            action: {
              label: "Undo",
              onClick: () => {
                budgetActions.deleteTransaction(newId);
                toast.info(`Restored: Removed transaction "${name}"`);
              },
            },
          });
          break;
        }

        case "delete_transaction": {
          const id = params.id;
          if (id) {
            const target = s.transactions.find((t) => t.id === id);
            if (target) {
              const savedTarget = { ...target };
              budgetActions.deleteTransaction(id);
              summary = `Deleted transaction "${savedTarget.name}" (${s.currency}${savedTarget.amount.toLocaleString()})`;
              toast.success(`🤖 AI Assistant: ${summary}`, {
                action: {
                  label: "Undo",
                  onClick: () => {
                    budgetActions.addTransaction({
                      type: savedTarget.type,
                      name: savedTarget.name,
                      amount: savedTarget.amount,
                      category: savedTarget.category,
                      date: savedTarget.date,
                      notes: savedTarget.notes,
                      source: savedTarget.source,
                      destinationSource: savedTarget.destinationSource,
                      vat: savedTarget.vat,
                      vatAllocations: savedTarget.vatAllocations,
                    });
                    toast.info(`Restored transaction "${savedTarget.name}"`);
                  },
                },
              });
            } else {
              summary = `Transaction with ID "${id}" was not found`;
              toast.info(`🤖 AI Assistant: ${summary}`);
            }
          }
          break;
        }

        case "edit_transaction": {
          const { id, updates } = params;
          if (id && updates) {
            const target = s.transactions.find((t) => t.id === id);
            if (target) {
              const original = { ...target };
              const cleanUpdates: Partial<Transaction> = { ...updates };
              if (updates.vat !== undefined) {
                cleanUpdates.vat = parseVatMode(updates.vat);
              }
              if (updates.destinationSource !== undefined || updates.destination !== undefined) {
                cleanUpdates.destinationSource = updates.destinationSource || updates.destination;
              }
              budgetActions.updateTransaction(id, cleanUpdates);
              summary = `Updated transaction "${target.name}"`;
              toast.success(`🤖 AI Assistant: ${summary}`, {
                action: {
                  label: "Undo",
                  onClick: () => {
                    budgetActions.updateTransaction(id, original);
                    toast.info(`Reverted changes on "${original.name}"`);
                  },
                },
              });
            } else {
              summary = `Transaction "${id}" not found for update`;
              toast.info(`🤖 AI Assistant: ${summary}`);
            }
          }
          break;
        }

        case "add_planned_bill": {
          const name = params.name || "Untitled Bill";
          const amount = Number(params.amount) || 0;
          const category = params.category || "Bills";
          const dueDay = params.dueDay ? Number(params.dueDay) : undefined;
          const notes = params.notes || "";

          const newId = budgetActions.addPlannedBill({
            name,
            amount,
            category,
            dueDay,
            notes,
            autoMatch: true,
            active: true,
          });

          summary = `Added planned bill "${name}" (${s.currency}${amount.toLocaleString()})`;
          toast.success(`🤖 AI Assistant: ${summary}`, {
            action: {
              label: "Undo",
              onClick: () => {
                budgetActions.deletePlannedBill(newId);
                toast.info(`Removed planned bill "${name}"`);
              },
            },
          });
          break;
        }

        case "delete_planned_bill": {
          const id = params.id;
          if (id) {
            const target = (s.plannedBills || []).find((b) => b.id === id);
            if (target) {
              const savedBill = { ...target };
              budgetActions.deletePlannedBill(id);
              summary = `Deleted planned bill "${savedBill.name}"`;
              toast.success(`🤖 AI Assistant: ${summary}`, {
                action: {
                  label: "Undo",
                  onClick: () => {
                    budgetActions.addPlannedBill({
                      name: savedBill.name,
                      amount: savedBill.amount,
                      category: savedBill.category,
                      dueDay: savedBill.dueDay,
                      notes: savedBill.notes,
                      autoMatch: savedBill.autoMatch,
                      active: savedBill.active,
                    });
                    toast.info(`Restored planned bill "${savedBill.name}"`);
                  },
                },
              });
            } else {
              summary = `Planned bill "${id}" not found`;
              toast.info(`🤖 AI Assistant: ${summary}`);
            }
          }
          break;
        }

        case "update_budget": {
          const { monthlyIncome, monthlyExpense, month, yearMonth } = params;
          const targetMonth = String(yearMonth || month || "").trim();
          if (targetMonth && /^\d{4}-\d{2}$/.test(targetMonth)) {
            const current = s.monthlyBudgets[targetMonth] || {
              income: s.monthlyIncomeBudget,
              expense: s.monthlyExpenseBudget,
            };
            const nextInc = monthlyIncome !== undefined ? Number(monthlyIncome) : current.income;
            const nextExp = monthlyExpense !== undefined ? Number(monthlyExpense) : current.expense;
            budgetActions.setMonthBudget(targetMonth, nextInc, nextExp);
            summary = `Updated budget for ${targetMonth}: Income ${s.currency}${nextInc.toLocaleString()} | Expense ${s.currency}${nextExp.toLocaleString()}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setMonthBudget(targetMonth, current.income, current.expense);
                  toast.info(`Reverted budget for ${targetMonth}`);
                },
              },
            });
          } else if (monthlyIncome !== undefined || monthlyExpense !== undefined) {
            const prevIncome = s.monthlyIncomeBudget;
            const prevExpense = s.monthlyExpenseBudget;
            const nextInc = monthlyIncome !== undefined ? Number(monthlyIncome) : prevIncome;
            const nextExp = monthlyExpense !== undefined ? Number(monthlyExpense) : prevExpense;
            if (monthlyIncome !== undefined) budgetActions.setMonthlyIncomeBudget(nextInc);
            if (monthlyExpense !== undefined) budgetActions.setMonthlyExpenseBudget(nextExp);
            summary = `Updated monthly budget targets: Income ${s.currency}${nextInc.toLocaleString()} | Expense ${s.currency}${nextExp.toLocaleString()}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setMonthlyIncomeBudget(prevIncome);
                  budgetActions.setMonthlyExpenseBudget(prevExpense);
                  toast.info(`Reverted budget targets`);
                },
              },
            });
          }
          break;
        }

        case "search_transactions": {
          const query = params.query || "";
          const category = params.category || "";
          const year = params.year || "";
          const searchParam = `${query} ${category} ${year}`.trim();
          const { matches, totalAmount, matchCount } = findRelevantTransactions(searchParam, s.transactions, 15);
          if (matches.length === 0) {
            summary = `No records found matching "${searchParam}"`;
            toast.info(`🤖 AI Assistant: ${summary}`);
          } else {
            summary = `Found ${matchCount} matching transactions (${s.currency}${totalAmount.toLocaleString()})`;
            const resultsText = matches
              .slice(0, 6)
              .map(
                (t) =>
                  `• ${t.date} [${t.type.toUpperCase()}] **${t.name}**: ${s.currency}${t.amount.toLocaleString()} (${t.category})`
              )
              .join("\n");
            cleanText = `${cleanText}\n\n🔍 **Search Results (${matchCount} found, sum ${s.currency}${totalAmount.toLocaleString()}):**\n${resultsText}`.trim();
            toast.success(`🤖 AI Assistant: ${summary}`);
          }
          break;
        }

        case "add_category": {
          const rawType = String(params.type || "expense").toLowerCase();
          const type: TxType =
            rawType === "income" || rawType === "transfer" || rawType === "advance" || rawType === "reimbursement"
              ? rawType
              : "expense";
          const name = String(params.name || params.category || "").trim();
          if (name) {
            budgetActions.addCategory(type, name);
            summary = `Added ${type} category "${name}"`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.removeCategory(type, name);
                  toast.info(`Removed category "${name}"`);
                },
              },
            });
          }
          break;
        }

        case "delete_category": {
          const rawType = String(params.type || "expense").toLowerCase();
          const type: TxType =
            rawType === "income" || rawType === "transfer" || rawType === "advance" || rawType === "reimbursement"
              ? rawType
              : "expense";
          const name = String(params.name || params.category || "").trim();
          if (name) {
            budgetActions.removeCategory(type, name);
            summary = `Deleted ${type} category "${name}"`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.addCategory(type, name);
                  toast.info(`Restored category "${name}"`);
                },
              },
            });
          }
          break;
        }

        case "add_source": {
          const name = String(params.name || params.source || "").trim();
          if (name) {
            budgetActions.addSource(name);
            summary = `Added payment/bank source "${name}"`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.removeSource(name);
                  toast.info(`Removed source "${name}"`);
                },
              },
            });
          }
          break;
        }

        case "delete_source": {
          const name = String(params.name || params.source || "").trim();
          if (name) {
            budgetActions.removeSource(name);
            summary = `Deleted payment/bank source "${name}"`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.addSource(name);
                  toast.info(`Restored source "${name}"`);
                },
              },
            });
          }
          break;
        }

        case "set_theme": {
          const rawTheme = String(params.theme || "").toLowerCase();
          if (rawTheme === "light" || rawTheme === "dark" || rawTheme === "system") {
            const prevTheme = s.theme;
            budgetActions.setTheme(rawTheme as "light" | "dark" | "system");
            summary = `Changed theme to ${rawTheme} mode`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setTheme(prevTheme);
                  toast.info(`Restored theme to ${prevTheme}`);
                },
              },
            });
          }
          break;
        }

        case "set_currency": {
          const currency = String(params.currency || params.symbol || "").trim();
          if (currency) {
            const prevCurrency = s.currency;
            budgetActions.setCurrency(currency);
            summary = `Changed currency to ${currency}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setCurrency(prevCurrency);
                  toast.info(`Restored currency to ${prevCurrency}`);
                },
              },
            });
          }
          break;
        }

        case "set_color_theme": {
          const rawColor = String(params.theme || params.colorTheme || params.color || "").toLowerCase().trim();
          const colorAliases: Record<string, ColorTheme> = {
            ocean: "ocean", teal: "ocean", cyan: "ocean",
            crimson: "crimson", red: "crimson",
            amber: "amber", yellow: "amber", gold: "amber", orange: "amber",
            violet: "violet", purple: "violet",
            rose: "rose", pink: "rose",
            slate: "slate", gray: "slate", grey: "slate",
            emerald: "emerald", green: "emerald",
            indigo: "indigo", blue: "indigo",
          };
          const matchedTheme = colorAliases[rawColor];
          if (matchedTheme) {
            const prevColor = s.colorTheme || "ocean";
            budgetActions.setColorTheme(matchedTheme);
            summary = `Changed color palette to ${matchedTheme}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setColorTheme(prevColor);
                  toast.info(`Restored color palette to ${prevColor}`);
                },
              },
            });
          }
          break;
        }

        case "set_language": {
          const rawLang = String(params.language || params.lang || "").trim();
          const langMap: Record<string, string> = {
            english: "en-US", en: "en-US", "en-us": "en-US",
            spanish: "es-ES", es: "es-ES", "es-es": "es-ES",
            french: "fr-FR", fr: "fr-FR", "fr-fr": "fr-FR",
            german: "de-DE", de: "de-DE", "de-de": "de-DE",
            portuguese: "pt-BR", pt: "pt-BR", "pt-br": "pt-BR",
            japanese: "ja-JP", ja: "ja-JP", "ja-jp": "ja-JP",
            chinese: "zh-CN", zh: "zh-CN", "zh-cn": "zh-CN",
            arabic: "ar-SA", ar: "ar-SA", "ar-sa": "ar-SA",
            italian: "it-IT", it: "it-IT", "it-it": "it-IT",
            korean: "ko-KR", ko: "ko-KR", "ko-kr": "ko-KR",
            system: "system", auto: "system",
          };
          const matchedCode = langMap[rawLang.toLowerCase()] || (SUPPORTED_LANGUAGES.some(l => l.code === rawLang) ? rawLang : undefined);
          if (matchedCode) {
            const prevLang = s.appLanguage || "en-US";
            budgetActions.setAppLanguage(matchedCode);
            summary = `Changed app language to ${matchedCode}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setAppLanguage(prevLang);
                  toast.info(`Restored app language to ${prevLang}`);
                },
              },
            });
          }
          break;
        }

        case "set_date_format": {
          const rawFmt = String(params.format || "").trim();
          const formatMap: Record<string, DateDisplayFormat> = {
            "dd/mm/yyyy": "dd/MM/yyyy",
            "dd-mm-yyyy": "dd-MM-yyyy",
            "mm/dd/yyyy": "MM/dd/yyyy",
            "yyyy-mm-dd": "yyyy-MM-dd",
            "dd mmm yyyy": "dd MMM yyyy",
            "mmm dd, yyyy": "MMM dd, yyyy",
          };
          const matchedFmt = formatMap[rawFmt.toLowerCase()] || (
            ["dd/MM/yyyy", "dd-MM-yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "dd MMM yyyy", "MMM dd, yyyy"].includes(rawFmt)
              ? (rawFmt as DateDisplayFormat)
              : undefined
          );
          if (matchedFmt) {
            const prevFmt = s.dateDisplayFormat || "dd/MM/yyyy";
            budgetActions.setDateDisplayFormat(matchedFmt);
            summary = `Changed date display format to ${matchedFmt}`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setDateDisplayFormat(prevFmt);
                  toast.info(`Restored date format to ${prevFmt}`);
                },
              },
            });
          }
          break;
        }

        case "set_vat_rate": {
          let rate = Number(params.rate);
          if (!isNaN(rate) && rate >= 0) {
            if (rate > 1) rate = rate / 100;
            const prevRate = s.vatRate;
            budgetActions.setVatRate(rate);
            summary = `Updated VAT rate to ${(rate * 100).toFixed(1)}%`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setVatRate(prevRate);
                  toast.info(`Restored VAT rate to ${(prevRate * 100).toFixed(1)}%`);
                },
              },
            });
          }
          break;
        }

        case "set_category_vat": {
          const rawType = String(params.type || "expense").toLowerCase();
          const type: TxType = rawType === "income" ? "income" : "expense";
          const name = String(params.name || params.category || "").trim();
          const enabled = params.enabled !== undefined ? Boolean(params.enabled) : true;
          if (name) {
            const prev = !!s.vatCategories[`${type}:${name}`];
            budgetActions.setCategoryVat(type, name, enabled);
            summary = `${enabled ? "Enabled" : "Disabled"} VAT for ${type} category "${name}"`;
            toast.success(`🤖 AI Assistant: ${summary}`, {
              action: {
                label: "Undo",
                onClick: () => {
                  budgetActions.setCategoryVat(type, name, prev);
                  toast.info(`Restored VAT setting for "${name}"`);
                },
              },
            });
          }
          break;
        }

        case "search_transactions": {
          const query = String(params.query || params.q || params.keyword || "").trim();
          const category = String(params.category || "").trim();
          const year = String(params.year || "").trim();
          const combined = [query, category, year].filter(Boolean).join(" ");
          const { matches, totalAmount, matchCount } = findRelevantTransactions(combined, s.transactions, 15);
          searchResults.push({
            query: combined,
            matches,
            totalAmount,
            matchCount,
          });
          if (matchCount > 0) {
            summary = `Found ${matchCount} matching transaction${matchCount === 1 ? "" : "s"} totaling ${s.currency}${totalAmount.toLocaleString()}`;
          } else {
            summary = `No transactions found matching "${combined}"`;
          }
          break;
        }
      }

      if (summary) {
        executedRecords.push({ toolName, summary });
      }
    } catch (err) {
      console.error("Failed to parse AI tool call JSON:", err, rawJsonStr);
    }
  }

  if (executedRecords.length > 0) {
    const summaryList = executedRecords.map((r) => `✅ *${r.summary}*`).join("\n");
    if (!cleanText.includes("✅ *")) {
      cleanText = `${cleanText}\n\n${summaryList}`.trim();
    }
  }

  return {
    executed: executedRecords.length > 0,
    toolCalls: executedRecords,
    toolName: executedRecords[0]?.toolName,
    summary: executedRecords.map((r) => r.summary).join("; "),
    cleanText,
    searchResults: searchResults.length > 0 ? searchResults : undefined,
  };
}
