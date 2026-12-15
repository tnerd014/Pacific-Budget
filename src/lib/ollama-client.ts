/**
 * ollama-client.ts
 * Dedicated client for local, 100% offline Ollama inference.
 * Zero telemetry, zero cloud data transfer, works completely on-device.
 */

import { budgetActions, getBudgetState, type AiKey } from "./budget-store";

export const DEFAULT_OLLAMA_HOST = "http://localhost:11434";

export interface OllamaModelInfo {
  id: string;
  name: string;
  sizeGb?: string;
  parameterSize?: string;
  quantization?: string;
  modifiedAt?: string;
}

export interface OllamaStatus {
  online: boolean;
  version?: string;
  host: string;
  error?: string;
}

/**
 * Pings Ollama server to check whether it is running locally.
 */
export async function checkOllamaConnection(
  host: string = DEFAULT_OLLAMA_HOST
): Promise<OllamaStatus> {
  const cleanHost = host.trim().replace(/\/v1.*$/, "").replace(/\/+$/, "") || DEFAULT_OLLAMA_HOST;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);

    const res = await fetch(`${cleanHost}/api/version`, {
      method: "GET",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        online: true,
        version: data.version || "running",
        host: cleanHost,
      };
    }
    return {
      online: false,
      host: cleanHost,
      error: `Server responded with HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      online: false,
      host: cleanHost,
      error: err instanceof Error ? err.message : "Connection refused",
    };
  }
}

/**
 * Fetches all models currently downloaded in the local Ollama instance.
 */
export async function fetchInstalledOllamaModels(
  host: string = DEFAULT_OLLAMA_HOST
): Promise<OllamaModelInfo[]> {
  const cleanHost = host.trim().replace(/\/v1.*$/, "").replace(/\/+$/, "") || DEFAULT_OLLAMA_HOST;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const res = await fetch(`${cleanHost}/api/tags`, {
      method: "GET",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return [];

    const data = await res.json();
    interface RawOllamaModel {
      name?: string;
      model?: string;
      size?: number;
      details?: {
        parameter_size?: string;
        quantization_level?: string;
      };
      modified_at?: string;
    }
    const models: RawOllamaModel[] = Array.isArray(data.models) ? data.models : [];

    return models
      .map((m: RawOllamaModel) => {
        const bytes = Number(m.size || 0);
        const sizeGb = bytes > 0 ? `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB` : undefined;
        return {
          id: m.name || m.model || "",
          name: m.name || m.model || "",
          sizeGb,
          parameterSize: m.details?.parameter_size,
          quantization: m.details?.quantization_level,
          modifiedAt: m.modified_at,
        };
      })
      .filter((m: OllamaModelInfo) => Boolean(m.name));
  } catch {
    return [];
  }
}

/**
 * Tests prompt generation with a specific local Ollama model.
 */
export async function testOllamaModelGeneration(
  host: string,
  modelName: string
): Promise<{ ok: boolean; response?: string; error?: string }> {
  const cleanHost = host.trim().replace(/\/v1.*$/, "").replace(/\/+$/, "") || DEFAULT_OLLAMA_HOST;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const res = await fetch(`${cleanHost}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelName,
        prompt: "Say 'Ollama is online' in 5 words or less.",
        stream: false,
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      return { ok: false, error: `HTTP ${res.status}: ${errText}` };
    }

    const data = await res.json();
    return { ok: true, response: data.response?.trim() };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to generate test response from model",
    };
  }
}

/**
 * Automatically creates or updates the local Ollama AI configuration in Pacific Budget.
 */
export function configureLocalOllamaKey(options: {
  host?: string;
  model?: string;
  setAsDefault?: boolean;
}): AiKey {
  const state = getBudgetState();
  const host = options.host?.trim() || DEFAULT_OLLAMA_HOST;
  const existingOllamaKey = (state.aiKeys || []).find((k) => k.provider === "ollama");

  const model = options.model || existingOllamaKey?.selectedModel || "llama3.2";
  const shouldDefault = options.setAsDefault ?? true;

  if (existingOllamaKey) {
    budgetActions.updateAiKey(existingOllamaKey.id, {
      key: host,
      selectedModel: model,
      label: `Local Ollama (${model})`,
    });
    if (shouldDefault) {
      budgetActions.setDefaultAiKey(existingOllamaKey.id);
    }
    return {
      ...existingOllamaKey,
      key: host,
      selectedModel: model,
      label: `Local Ollama (${model})`,
      isDefault: shouldDefault,
    };
  } else {
    const newKey: AiKey = {
      id: "local-ollama-" + Math.random().toString(36).slice(2, 8),
      label: `Local Ollama (${model})`,
      key: host,
      provider: "ollama",
      selectedModel: model,
      isDefault: shouldDefault,
    };
    budgetActions.addAiKey(newKey);
    if (shouldDefault) {
      budgetActions.setDefaultAiKey(newKey.id);
    }
    return newKey;
  }
}
