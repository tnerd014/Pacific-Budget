import type { AiProvider, TxType } from "./budget-store";

/** Detect which AI provider an API key belongs to by prefix */
export function detectProvider(apiKey: string): AiProvider {
  const trimmed = apiKey.trim();
  if (trimmed.startsWith("xai-")) return "grok";
  if (trimmed.startsWith("gsk_")) return "groq";
  if (trimmed.startsWith("sk-ant-")) return "anthropic";
  if (trimmed.startsWith("AIza") || trimmed.startsWith("AQ.") || trimmed.startsWith("ya29.")) return "gemini";
  if (trimmed.startsWith("sk-")) return "openai";
  if (trimmed.toLowerCase().includes("ollama") || trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.includes("11434")) return "ollama";
  if (trimmed.toLowerCase().includes("webllm") || trimmed.includes("local-in-app")) return "webllm";
  return "unknown";
}

export interface AiRow {
  description: string;
  amount: number;
  type: TxType;
}

/**
 * Ask the AI to suggest a category for each row.
 * Returns a parallel array of category strings.
 * Falls back to "Uncategorised" on any error.
 */
export async function suggestCategories(
  rows: AiRow[],
  apiKey: string,
  provider: AiProvider,
  allCategories: string[],
  model?: string,
): Promise<string[]> {
  if (!apiKey || provider === "unknown" || rows.length === 0) {
    return rows.map(() => "Uncategorised");
  }

  const catList = allCategories.join(", ");
  const rowList = rows
    .map((r, i) => `${i + 1}. "${r.description}" — ${r.type} of ${r.amount}`)
    .join("\n");

  const prompt = `You are a personal finance categoriser. Given the following bank statement rows and available categories, return ONLY a JSON array of category strings (one per row, in the same order). Pick the best matching category from the list. If nothing fits, use "Uncategorised".

Available categories: ${catList}

Rows:
${rowList}

Respond with ONLY a valid JSON array, e.g.: ["Groceries","Salary","Uncategorised"]`;

  const executeCall = async (targetModel?: string): Promise<string[]> => {
    let responseText = "";

    if (provider === "openai") {
      const activeModel = targetModel || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(`OpenAI error (${res.status}): ${(errJson as any)?.error?.message || res.statusText}`);
      }
      const data = await res.json();
      responseText = data.choices?.[0]?.message?.content ?? "[]";
    } else if (provider === "anthropic") {
      const activeModel = targetModel || "claude-3-5-haiku-20241022";
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: activeModel,
          max_tokens: 1024,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(`Anthropic error (${res.status}): ${(errJson as any)?.error?.message || res.statusText}`);
      }
      const data = await res.json();
      responseText = data.content?.[0]?.text ?? "[]";
    } else if (provider === "gemini") {
      const geminiModel = targetModel || "gemini-2.0-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        },
      );
      if (!res.ok) {
        if (res.status === 429) throw new Error("Gemini API quota/rate limit exceeded (429). Please wait a moment or try another key.");
        if (res.status === 404) throw new Error(`Gemini model "${geminiModel}" not found (404)`);
        const errJson = await res.json().catch(() => ({}));
        throw new Error(`Gemini error (${res.status}): ${(errJson as any)?.error?.message || res.statusText}`);
      }
      const data = await res.json();
      responseText =
        data.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
    } else if (provider === "grok") {
      const activeModel = targetModel || "grok-3";
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [
            {
              role: "system",
              content: "You are a financial categorisation assistant. Return only valid JSON arrays of strings. No markdown, no code fences.",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0,
          max_tokens: 1024,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => res.statusText);
        let errMsg: string;
        try { const p = JSON.parse(errBody); errMsg = p?.error?.message ?? p?.message ?? errBody; } catch { errMsg = errBody; }
        throw new Error(`Grok error: ${res.status}: ${errMsg}`);
      }
      const data = await res.json();
      responseText = data.choices?.[0]?.message?.content ?? "[]";
    } else if (provider === "groq") {
      const activeModel = targetModel || "llama-3.3-70b-versatile";
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [
            {
              role: "system",
              content: "You are a financial categorisation assistant. Return only valid JSON arrays of strings. No markdown, no code fences.",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => res.statusText);
        let errMsg: string;
        try { const p = JSON.parse(errBody); errMsg = p?.error?.message ?? p?.message ?? errBody; } catch { errMsg = errBody; }
        throw new Error(`Groq error: ${res.status}: ${errMsg}`);
      }
      const data = await res.json();
      responseText = data.choices?.[0]?.message?.content ?? "[]";
    } else if (provider === "ollama") {
      const activeModel = targetModel || "llama3.2";
      const base = apiKey?.trim().startsWith("http")
        ? apiKey.trim().replace(/\/v1.*$/, "")
        : "http://localhost:11434";
      const res = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [
            {
              role: "system",
              content: "You are a financial categorisation assistant. Return only valid JSON arrays of strings. No markdown, no code fences.",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => res.statusText);
        let errMsg: string;
        try { const p = JSON.parse(errBody); errMsg = p?.error?.message ?? p?.message ?? errBody; } catch { errMsg = errBody; }
        throw new Error(`Ollama error: ${res.status}: ${errMsg}`);
      }
      const data = await res.json();
      responseText = data.choices?.[0]?.message?.content ?? "[]";
    } else if (provider === "webllm") {
      const activeModel = targetModel || "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
      const { streamInAppChat } = await import("./offline-ai-service");
      responseText = await streamInAppChat({
        modelId: activeModel,
        messages: [
          {
            role: "system",
            content: "You are a financial categorisation assistant. Return only valid JSON arrays of strings. No markdown, no code fences.",
          },
          { role: "user", content: prompt },
        ],
        onChunk: () => {},
      });
    } else {
      return rows.map(() => "Uncategorised");
    }

    // Extract JSON array from response (model may wrap in markdown)
    const match = responseText.match(/\[[\s\S]*\]/);
    if (!match) return rows.map(() => "Uncategorised");
    const parsed: unknown = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return rows.map(() => "Uncategorised");

    // Align length, fall back per-row if needed
    return rows.map((_, i) =>
      typeof parsed[i] === "string" && parsed[i]
        ? (parsed[i] as string)
        : "Uncategorised",
    );
  };

  try {
    return await executeCall(model);
  } catch (err) {
    const defaultModel = getDefaultModelForProvider(provider);
    if (model && model !== defaultModel && isModelUnavailableError(err)) {
      console.warn(`[ai-parser] Model "${model}" failed with unavailable/decommissioned error. Retrying with active fallback "${defaultModel}"...`);
      try {
        return await executeCall(defaultModel);
      } catch (retryErr) {
        console.error("[ai-parser] suggestCategories fallback retry failed:", retryErr);
      }
    } else {
      console.error("[ai-parser] suggestCategories failed:", err);
    }
    return rows.map(() => "Uncategorised");
  }
}

/** Quick key-validation ping — returns true if the key is accepted */
export async function testApiKey(
  apiKey: string,
  provider: AiProvider,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const result = await suggestCategories(
      [{ description: "test", amount: 1, type: "expense" }],
      apiKey,
      provider,
      ["Test"],
    );
    return { ok: result.length > 0 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

// ---------------------------------------------------------------------------
// Curated Active Production Models (2025/2026) per provider
// ---------------------------------------------------------------------------

export interface ModelMeta {
  id: string;
  name: string;
  badge?: "Recommended" | "Fast" | "Smart" | "Reasoning";
  isDefault?: boolean;
}

export const ACTIVE_PRODUCTION_MODELS: Record<AiProvider, ModelMeta[]> = {
  openai: [
    { id: "gpt-4o-mini", name: "GPT-4o Mini", badge: "Recommended", isDefault: true },
    { id: "gpt-4o", name: "GPT-4o", badge: "Smart" },
    { id: "o3-mini", name: "o3-mini", badge: "Reasoning" },
    { id: "o1", name: "o1", badge: "Reasoning" },
    { id: "chatgpt-4o-latest", name: "ChatGPT 4o", badge: "Smart" },
  ],
  gemini: [
    { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", badge: "Recommended", isDefault: true },
    { id: "gemini-2.0-flash-lite", name: "Gemini 2.0 Flash Lite", badge: "Fast" },
    { id: "gemini-1.5-flash", name: "Gemini 1.5 Flash", badge: "Fast" },
    { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro", badge: "Smart" },
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", badge: "Fast" },
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", badge: "Smart" },
  ],
  anthropic: [
    { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku", badge: "Recommended", isDefault: true },
    { id: "claude-3-7-sonnet-20250219", name: "Claude 3.7 Sonnet", badge: "Smart" },
    { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet", badge: "Smart" },
    { id: "claude-3-opus-20240229", name: "Claude 3 Opus", badge: "Smart" },
  ],
  grok: [
    { id: "grok-3", name: "Grok 3", badge: "Recommended", isDefault: true },
    { id: "grok-3-mini", name: "Grok 3 Mini", badge: "Fast" },
    { id: "grok-2-1212", name: "Grok 2", badge: "Smart" },
    { id: "grok-2-vision-1212", name: "Grok 2 Vision", badge: "Smart" },
  ],
  groq: [
    { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B", badge: "Recommended", isDefault: true },
    { id: "llama-3.1-8b-instant", name: "Llama 3.1 8B", badge: "Fast" },
    { id: "deepseek-r1-distill-llama-70b", name: "DeepSeek R1 Distill 70B", badge: "Reasoning" },
    { id: "gemma2-9b-it", name: "Gemma 2 9B", badge: "Fast" },
  ],
  ollama: [
    { id: "llama3.2", name: "Llama 3.2", badge: "Recommended", isDefault: true },
    { id: "llama3.2:1b", name: "Llama 3.2 1B", badge: "Fast" },
    { id: "qwen2.5", name: "Qwen 2.5", badge: "Smart" },
    { id: "deepseek-r1", name: "DeepSeek R1", badge: "Reasoning" },
    { id: "mistral", name: "Mistral 7B", badge: "Fast" },
    { id: "phi3", name: "Phi-3 Mini", badge: "Fast" },
  ],
  webllm: [
    { id: "SmolLM2-360M-Instruct-q4f16_1-MLC", name: "SmolLM2 360M", badge: "Fast" },
    { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", name: "Qwen 2.5 0.5B", badge: "Recommended", isDefault: true },
    { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", name: "Llama 3.2 1B", badge: "Smart" },
  ],
  unknown: [],
};

export const FALLBACK_MODELS: Record<string, string[]> = {
  openai: ACTIVE_PRODUCTION_MODELS.openai.map((m) => m.id),
  gemini: ACTIVE_PRODUCTION_MODELS.gemini.map((m) => m.id),
  anthropic: ACTIVE_PRODUCTION_MODELS.anthropic.map((m) => m.id),
  grok: ACTIVE_PRODUCTION_MODELS.grok.map((m) => m.id),
  groq: ACTIVE_PRODUCTION_MODELS.groq.map((m) => m.id),
  ollama: ACTIVE_PRODUCTION_MODELS.ollama.map((m) => m.id),
  webllm: ACTIVE_PRODUCTION_MODELS.webllm.map((m) => m.id),
};

export const DECOMMISSIONED_MODELS = new Set([
  // Groq decommissioned / deprecated
  "llama3-70b-8192", "llama3-8b-8192", "llama-3.1-70b-versatile", "mixtral-8x7b-32768", "gemma-7b-it",
  "whisper-large-v3", "whisper-large-v3-turbo", "distil-whisper-large-v3-en", "llama-guard-3-8b",
  "llama3-groq-70b-8192-tool-use-preview", "llama3-groq-8b-8192-tool-use-preview",
  // OpenAI decommissioned / legacy / non-chat
  "gpt-3.5-turbo", "gpt-3.5-turbo-0301", "gpt-3.5-turbo-0613", "gpt-3.5-turbo-16k", "gpt-3.5-turbo-16k-0613",
  "gpt-3.5-turbo-1106", "gpt-3.5-turbo-0125", "gpt-4-0314", "gpt-4-0613", "gpt-4-32k", "gpt-4-32k-0314",
  "gpt-4-32k-0613", "gpt-4-1106-preview", "gpt-4-0125-preview", "gpt-4-vision-preview", "gpt-4-turbo-preview",
  "text-embedding-ada-002", "text-embedding-3-small", "text-embedding-3-large", "dall-e-2", "dall-e-3",
  "tts-1", "tts-1-hd", "whisper-1", "babbage-002", "davinci-002", "text-moderation-latest",
  "text-moderation-stable", "omni-moderation-latest", "omni-moderation-2024-09-26",
  // Gemini decommissioned / non-chat / experimental aliases
  "gemini-1.0-pro", "gemini-1.0-pro-vision", "gemini-1.0-pro-001", "gemini-pro", "gemini-pro-vision",
  "gemini-1.0-pro-vision-latest", "gemini-1.5-pro-preview-0409", "gemini-1.5-pro-preview-0514",
  "gemini-1.5-flash-preview-0514", "gemini-exp-1114", "gemini-exp-1121", "gemini-exp-1206",
  "gemini-exp-0827", "gemini-2.0-flash-exp", "gemini-2.0-flash-thinking-exp-1219",
  "gemini-2.0-flash-thinking-exp-01-21", "gemini-3.7-flash-video-understanding-eap",
  "gemini-flash-latest", "gemini-pro-latest", "embedding-001", "text-embedding-004", "aqa",
  "imagen-3.0-generate-002",
  // Anthropic decommissioned
  "claude-2.0", "claude-2.1", "claude-instant-1.2", "claude-3-haiku-20240307", "claude-1.0", "claude-1.3",
]);

export function isInvalidOrDecommissioned(id: string): boolean {
  if (!id || typeof id !== "string") return true;
  const trimmed = id.trim();
  if (DECOMMISSIONED_MODELS.has(trimmed)) return true;
  const lower = trimmed.toLowerCase();

  // Non-chat / non-generative tasks
  if (
    lower.includes("embedding") ||
    lower.includes("whisper") ||
    lower.includes("tts") ||
    lower.includes("dall-e") ||
    lower.includes("moderation") ||
    lower.includes("babbage") ||
    lower.includes("davinci") ||
    lower.includes("audio-preview") ||
    lower.includes("guard") ||
    lower.includes("imagen") ||
    lower.includes("aqa") ||
    lower.includes("rerank") ||
    lower.includes("transcription") ||
    lower.includes("search")
  ) {
    return true;
  }

  // Experimental, EAP, internal or unreleased endpoints
  if (
    lower.includes("-eap") ||
    lower.includes("video-understanding") ||
    lower.includes("-custom") ||
    lower.includes("-robotics") ||
    lower.includes("-internal") ||
    lower.includes("-canary") ||
    lower.includes("-exp-") ||
    lower.endsWith("-exp") ||
    lower.includes("experimental")
  ) {
    return true;
  }

  // Check if it's explicitly supported in our curated list
  const isExplicitlySupported = Object.values(ACTIVE_PRODUCTION_MODELS).some((list) =>
    list.some((m) => m.id === trimmed),
  );

  if (!isExplicitlySupported) {
    // Deprecated dated snapshots
    if (
      lower.startsWith("gpt-3.5") ||
      lower.startsWith("gpt-4-0") ||
      lower.startsWith("gpt-4-1") ||
      lower.startsWith("gpt-4-32k") ||
      lower.includes("preview-") ||
      /-\d{4}$/.test(lower) ||
      /-\d{4}-\d{2}-\d{2}$/.test(lower)
    ) {
      return true;
    }
  }

  return false;
}

export function isModelUnavailableError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("404") ||
    msg.includes("410") ||
    msg.includes("not found") ||
    msg.includes("decommissioned") ||
    msg.includes("deprecated") ||
    msg.includes("does not exist") ||
    msg.includes("model_decommissioned") ||
    msg.includes("is not supported") ||
    msg.includes("unsupported model")
  );
}

export function getModelBadge(modelId: string): string | null {
  for (const list of Object.values(ACTIVE_PRODUCTION_MODELS)) {
    const found = list.find((m) => m.id === modelId);
    if (found?.badge) return found.badge;
  }
  const lower = modelId.toLowerCase();
  if (lower.includes("flash") || lower.includes("instant") || lower.includes("mini") || lower.includes("8b") || lower.includes("lite")) {
    return "Fast";
  }
  if (lower.includes("r1") || lower.includes("o1") || lower.includes("o3") || lower.includes("reason")) {
    return "Reasoning";
  }
  if (lower.includes("pro") || lower.includes("sonnet") || lower.includes("70b") || lower.includes("opus")) {
    return "Smart";
  }
  return null;
}

export function getModelDisplayName(modelId: string): string {
  for (const list of Object.values(ACTIVE_PRODUCTION_MODELS)) {
    const found = list.find((m) => m.id === modelId);
    if (found) return found.name;
  }
  // Auto-format unlisted active models cleanly
  if (modelId.startsWith("gemini-")) {
    return modelId
      .split("-")
      .map((part) => (part === "gemini" ? "Gemini" : part.charAt(0).toUpperCase() + part.slice(1)))
      .join(" ");
  }
  if (modelId.startsWith("claude-")) {
    return modelId
      .split("-")
      .map((part) => (part === "claude" ? "Claude" : part.charAt(0).toUpperCase() + part.slice(1)))
      .join(" ");
  }
  return modelId;
}

export function getDefaultModelForProvider(provider: AiProvider): string {
  const defaultMeta = ACTIVE_PRODUCTION_MODELS[provider]?.find((m) => m.isDefault);
  return defaultMeta?.id ?? FALLBACK_MODELS[provider]?.[0] ?? "gpt-4o-mini";
}

/**
 * Fetch available active models for a given API key / provider.
 * Automatically filters out decommissioned, experimental, embedding, and non-chat models.
 * Prioritizes active recommended models at the top.
 */
export async function fetchAvailableModels(
  apiKey: string,
  provider: AiProvider,
): Promise<string[]> {
  const defaultCurated = FALLBACK_MODELS[provider] ?? [];
  try {
    if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        const liveIds: string[] = (data.data ?? [])
          .map((m: { id: string }) => m.id)
          .filter(
            (id: string) =>
              (id.startsWith("gpt-") ||
                id.startsWith("o1") ||
                id.startsWith("o3") ||
                id.startsWith("o4") ||
                id.startsWith("chatgpt-")) &&
              !isInvalidOrDecommissioned(id),
          );

        if (liveIds.length > 0) {
          const combined = Array.from(new Set([...defaultCurated, ...liveIds]));
          return combined.filter((id) => !isInvalidOrDecommissioned(id));
        }
      }
    } else if (provider === "groq") {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        const liveIds: string[] = (data.data ?? [])
          .filter((m: { id: string; active?: boolean }) => m.active !== false && !isInvalidOrDecommissioned(m.id))
          .map((m: { id: string }) => m.id);

        if (liveIds.length > 0) {
          const combined = Array.from(new Set([...defaultCurated, ...liveIds]));
          return combined.filter((id) => !isInvalidOrDecommissioned(id));
        }
      }
    } else if (provider === "grok") {
      const res = await fetch("https://api.x.ai/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        const liveIds: string[] = (data.data ?? [])
          .map((m: { id: string }) => m.id)
          .filter((id: string) => !isInvalidOrDecommissioned(id));

        if (liveIds.length > 0) {
          const combined = Array.from(new Set([...defaultCurated, ...liveIds]));
          return combined.filter((id) => !isInvalidOrDecommissioned(id));
        }
      }
    } else if (provider === "gemini") {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
        {
          headers: { "x-goog-api-key": apiKey },
        },
      );
      if (res.ok) {
        const data = await res.json();
        const liveIds: string[] = (data.models ?? [])
          .filter((m: { name: string; supportedGenerationMethods?: string[] }) => {
            const name = m.name.replace("models/", "");
            if (!name.startsWith("gemini")) return false;
            // Verify model supports text generation
            if (
              Array.isArray(m.supportedGenerationMethods) &&
              !m.supportedGenerationMethods.includes("generateContent")
            ) {
              return false;
            }
            return !isInvalidOrDecommissioned(name);
          })
          .map((m: { name: string }) => m.name.replace("models/", ""));

        if (liveIds.length > 0) {
          const combined = Array.from(new Set([...defaultCurated, ...liveIds]));
          return combined.filter((id) => !isInvalidOrDecommissioned(id));
        }
      }
    } else if (provider === "ollama") {
      const endpoint = apiKey?.trim().startsWith("http")
        ? apiKey.trim().replace(/\/v1.*$/, "")
        : "http://localhost:11434";
      const res = await fetch(`${endpoint}/api/tags`).catch(() => null);
      if (res && res.ok) {
        const data = await res.json();
        const liveIds: string[] = (data.models ?? [])
          .map((m: { name?: string; model?: string }) => m.name || m.model || "")
          .filter((name: string) => Boolean(name));
        if (liveIds.length > 0) {
          return Array.from(new Set([...defaultCurated, ...liveIds]));
        }
      }
    } else if (provider === "webllm") {
      return defaultCurated;
    }
  } catch {
    // Network / CORS error — fall back to curated list
  }

  return defaultCurated.filter((id) => !isInvalidOrDecommissioned(id));
}

