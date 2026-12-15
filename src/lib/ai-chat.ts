import type { AiProvider } from "./budget-store";
import { getBudgetState } from "./budget-store";
import { getAiToolsPromptInstructions } from "./ai-tools";
import { getAiLanguageInstruction } from "./i18n";
import { getDefaultModelForProvider, isModelUnavailableError } from "./ai-parser";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  image?: {
    mimeType: string;
    base64: string;
  };
}

export type StreamChunkCallback = (chunk: string, accumulated: string) => void;

function getSystemPrompt(
  s: ReturnType<typeof getBudgetState>,
  writePermissionEnabled: boolean,
  budgetSnapshot?: string
): string {
  const langInstruction = getAiLanguageInstruction(s.appLanguage || "en-US");
  const writePrompt = writePermissionEnabled
    ? getAiToolsPromptInstructions(s.currency)
    : "7. READ-ONLY ACCESS: You have full read-only visibility into all of the user's financial data. You CANNOT create, edit, or delete any data directly. If asked to make changes or edits, explain that you are read-only and guide the user on which tab/screen in the app to perform the action.";

  const snapshotSection = budgetSnapshot
    ? `\n\n[Budget Snapshot]\n${budgetSnapshot}\n[End Budget Snapshot]`
    : "";

  return `You are Pacific Budget's AI Financial Assistant. 
CRITICAL INSTRUCTIONS:
1. ${langInstruction}
2. BE EXTREMELY SUCCINCT. Do NOT write long essays or bulky lists. Keep responses to 1-3 short sentences unless answering a detailed transaction query.
3. Be direct and straight to the point. No fluff, no jargon.
4. NEVER make up or guess data. ONLY use the exact numbers and transactions provided in the [Budget Snapshot].
5. Give genuine, practical advice based ONLY on their real data.
6. Use the user's currency symbol (${s.currency}).
7. Be conversational: if the user just says "hi" or greets you, just say hello back and ask how you can help. DO NOT dump budget statistics unless they ask a specific question.
8. If the user attaches an image of a receipt or invoice, inspect the image to extract the merchant/payee, total amount, transaction date, likely category, and optional VAT. Then invoke [TOOL_CALL: add_transaction {...}] to log it cleanly.
${writePrompt}${snapshotSection}`;
}

/**
 * Ultra-compact prompt specifically designed for on-device Small Language Models (360M / 0.5B).
 * Trims context from 3,500 tokens down to ~150 tokens so local GPU prefill completes in 1-2s instead of 60s+.
 */
function getCompactLocalPrompt(
  s: ReturnType<typeof getBudgetState>,
  writePermissionEnabled = false
): string {
  const now = new Date();
  const currentMonthKey = now.toISOString().substring(0, 7);
  
  let monthIncome = 0;
  let monthExpense = 0;
  const recentTxs: string[] = [];

  for (let i = s.transactions.length - 1; i >= 0; i--) {
    const t = s.transactions[i];
    if (t.date?.startsWith(currentMonthKey)) {
      if (t.type === "income" || t.type === "reimbursement") monthIncome += t.amount;
      if (t.type === "expense" || t.type === "advance") monthExpense += t.amount;
    }
    if (recentTxs.length < 5) {
      recentTxs.push(`• ${t.date}: ${t.name} (${t.type} ${s.currency}${t.amount})`);
    }
  }

  const balance = monthIncome - monthExpense;

  const toolInstruction = writePermissionEnabled
    ? `\nTo add transactions from receipts, invoices, or user commands, output:
[TOOL_CALL: add_transaction {"name": "Merchant", "amount": 12.50, "type": "expense", "category": "Groceries", "date": "YYYY-MM-DD"}]`
    : `\nWrite permission is disabled. Do not invoke tool calls.`;

  return `You are Pacific Budget's offline assistant. Keep all answers to 1-2 concise sentences.
Currency: ${s.currency}
This Month: Income ${s.currency}${monthIncome.toLocaleString()}, Expenses ${s.currency}${monthExpense.toLocaleString()}, Net Balance: ${s.currency}${balance.toLocaleString()}
Recent Transactions:
${recentTxs.join("\n") || "None"}
If [Receipt OCR Content] is present:
1. Extract merchant name, total amount, date, and category.
2. Confirm what was found.${toolInstruction}
Answer the user's question directly based on these numbers.`;
}

/**
 * Streams a multi-turn conversation from the active AI provider in real-time.
 */
export async function callAiChatStream(
  messages: ChatMessage[],
  apiKey: string,
  provider: AiProvider,
  model?: string,
  writePermissionEnabled = false,
  onChunk?: StreamChunkCallback,
  signal?: AbortSignal,
  budgetSnapshot?: string
): Promise<string> {
  const s = getBudgetState();
  const systemPrompt = getSystemPrompt(s, writePermissionEnabled, budgetSnapshot);

  const executeProviderStream = async (targetModel?: string): Promise<string> => {
    let accumulated = "";

    // 0. In-App Offline WebLLM Model (100% on-device WebGPU + On-Device OCR)
    if (provider === "webllm") {
      const { streamInAppChat } = await import("./offline-ai-service");
      const localSystemPrompt = getCompactLocalPrompt(s, writePermissionEnabled);

      // Deep-clone messages to avoid mutating callers' React state
      const messagesWithOcr = messages.map((m) => ({
        ...m,
        image: m.image ? { ...m.image } : undefined,
      }));

      const lastMsgWithImage = [...messagesWithOcr].reverse().find((m) => m.image);

      if (lastMsgWithImage?.image && !lastMsgWithImage.content.includes("[Receipt OCR Content]")) {
        try {
          if (onChunk) {
            onChunk("🔍 Reading receipt with on-device OCR...\n\n", "🔍 Reading receipt with on-device OCR...\n\n");
          }
          const { extractImageTextFromBase64, parseRawTextToReceiptData } = await import("./local-receipt-ocr");
          const ocrText = await extractImageTextFromBase64(
            lastMsgWithImage.image.base64,
            lastMsgWithImage.image.mimeType,
            (progressMsg) => {
              if (onChunk) {
                onChunk(`🔍 ${progressMsg}\n\n`, `🔍 ${progressMsg}\n\n`);
              }
            }
          );

          if (ocrText && ocrText.trim()) {
            const detected = parseRawTextToReceiptData(
              ocrText,
              s.incomeCategories || [],
              s.expenseCategories || []
            );

            const hint = detected
              ? `\n[Detected Fields]: Merchant: "${detected.name}", Amount: ${detected.amount}, Date: "${detected.date}", Category: "${detected.category}"`
              : "";

            lastMsgWithImage.content = `${lastMsgWithImage.content || "Extract and log this receipt."}\n\n[Receipt OCR Content]:\n${ocrText.slice(0, 1500)}${hint}`;
          } else {
            lastMsgWithImage.content = `${lastMsgWithImage.content || ""}\n\n[Receipt OCR Notice: No clear text could be detected in the attached image.]`;
          }
        } catch (ocrErr) {
          console.warn("[webllm] Local OCR processing failed:", ocrErr);
          lastMsgWithImage.content = `${lastMsgWithImage.content || ""}\n\n[Receipt OCR Notice: Local OCR failed to process the image.]`;
        }
      }

      const recentMessages = messagesWithOcr.slice(-4).map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));
      const formattedMessages = [
        { role: "system" as const, content: localSystemPrompt },
        ...recentMessages,
      ];
      return await streamInAppChat({
        modelId: targetModel || "SmolLM2-360M-Instruct-q4f16_1-MLC",
        messages: formattedMessages,
        onChunk: (chunk) => {
          accumulated += chunk;
          if (onChunk) onChunk(chunk, accumulated);
        },
        signal,
      });
    }

    // 1. OpenAI / Groq / Grok / Ollama (OpenAI-compatible SSE streaming)
    if (provider === "openai" || provider === "groq" || provider === "grok" || provider === "ollama") {
      let endpoint = "https://api.openai.com/v1/chat/completions";
      let activeModel = targetModel || "gpt-4o-mini";
      const headers: Record<string, string> = { "Content-Type": "application/json" };

      if (provider === "groq") {
        endpoint = "https://api.groq.com/openai/v1/chat/completions";
        activeModel = targetModel || "llama-3.3-70b-versatile";
        headers.Authorization = `Bearer ${apiKey}`;
      } else if (provider === "grok") {
        endpoint = "https://api.x.ai/v1/chat/completions";
        activeModel = targetModel || "grok-3";
        headers.Authorization = `Bearer ${apiKey}`;
      } else if (provider === "ollama") {
        const base = apiKey?.trim().startsWith("http")
          ? apiKey.trim().replace(/\/v1.*$/, "")
          : "http://localhost:11434";
        endpoint = `${base}/v1/chat/completions`;
        activeModel = targetModel || "llama3.2";
      } else {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      const formattedMessages = [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => {
          if (m.image) {
            const dataUrl = m.image.base64.startsWith("data:")
              ? m.image.base64
              : `data:${m.image.mimeType};base64,${m.image.base64}`;
            return {
              role: m.role,
              content: [
                { type: "text", text: m.content || "Analyze this receipt image." },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            };
          }
          return { role: m.role, content: m.content };
        }),
      ];

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal,
        body: JSON.stringify({
          model: activeModel,
          messages: formattedMessages,
          temperature: 0.7,
          max_tokens: 2500,
          stream: true,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(`${provider.toUpperCase()} error (${res.status}): ${errJson?.error?.message || res.statusText}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]") continue;
          if (trimmed.startsWith("data: ")) {
            try {
              const json = JSON.parse(trimmed.slice(6));
              const delta = json.choices?.[0]?.delta?.content || "";
              if (delta) {
                accumulated += delta;
                onChunk?.(delta, accumulated);
              }
            } catch {
              // Partial SSE chunk, ignore
            }
          }
        }
      }

      return accumulated || "I processed your request.";

    // 2. Anthropic SSE Streaming
    } else if (provider === "anthropic") {
      const activeModel = targetModel || "claude-3-5-haiku-20241022";
      const formattedMessages = messages.map((m) => {
        if (m.image) {
          const rawBase64 = m.image.base64.replace(/^data:[^;]+;base64,/, "");
          return {
            role: m.role,
            content: [
              { type: "text", text: m.content || "Analyze this receipt image." },
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: m.image.mimeType || "image/jpeg",
                  data: rawBase64,
                },
              },
            ],
          };
        }
        return { role: m.role, content: m.content };
      });

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        signal,
        body: JSON.stringify({
          model: activeModel,
          system: systemPrompt,
          max_tokens: 2500,
          messages: formattedMessages,
          stream: true,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(`Anthropic error (${res.status}): ${errJson?.error?.message || res.statusText}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith("data: ")) {
            try {
              const json = JSON.parse(trimmed.slice(6));
              if (json.type === "content_block_delta" && json.delta?.text) {
                accumulated += json.delta.text;
                onChunk?.(json.delta.text, accumulated);
              }
            } catch {
              // Ignore partial chunk
            }
          }
        }
      }

      return accumulated || "I processed your request.";

    // 3. Gemini SSE Streaming
    } else if (provider === "gemini") {
      const geminiModel = targetModel || "gemini-2.0-flash";
      const geminiContents = [
        { role: "user", parts: [{ text: systemPrompt }] },
        { role: "model", parts: [{ text: "Understood, I'm ready to help." }] },
        ...messages.map((m) => {
          const parts: any[] = [{ text: m.content }];
          if (m.image) {
            const rawBase64 = m.image.base64.replace(/^data:[^;]+;base64,/, "");
            parts.push({
              inline_data: {
                mime_type: m.image.mimeType || "image/jpeg",
                data: rawBase64,
              },
            });
          }
          return {
            role: m.role === "user" ? "user" : "model",
            parts,
          };
        }),
      ];

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:streamGenerateContent?alt=sse&key=${apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          signal,
          body: JSON.stringify({
            contents: geminiContents,
            generationConfig: { maxOutputTokens: 2500 },
          }),
        },
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(`Gemini error (${res.status}): ${errJson?.error?.message || res.statusText}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]") continue;
          if (trimmed.startsWith("data: ")) {
            try {
              const json = JSON.parse(trimmed.slice(6));
              const delta = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
              if (delta) {
                accumulated += delta;
                onChunk?.(delta, accumulated);
              }
            } catch {
              // Ignore partial chunk
            }
          }
        }
      }

      return accumulated || "I processed your request.";
    }

    throw new Error(`Unsupported AI provider: ${provider}`);
  };

  try {
    return await executeProviderStream(model);
  } catch (err) {
    const defaultModel = getDefaultModelForProvider(provider);
    if (model && model !== defaultModel && isModelUnavailableError(err)) {
      console.warn(`[ai-chat] Model "${model}" failed. Retrying with active default "${defaultModel}"...`);
      return await executeProviderStream(defaultModel);
    }
    throw err;
  }
}

/**
 * Non-streaming wrapper for backward compatibility and simple evaluations.
 */
export async function callAiChat(
  messages: ChatMessage[],
  apiKey: string,
  provider: AiProvider,
  model?: string,
  writePermissionEnabled = false,
  budgetSnapshot?: string
): Promise<string> {
  return callAiChatStream(messages, apiKey, provider, model, writePermissionEnabled, undefined, undefined, budgetSnapshot);
}
