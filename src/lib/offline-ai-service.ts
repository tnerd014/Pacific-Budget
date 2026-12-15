/**
 * offline-ai-service.ts
 * Unified on-device AI Engine supporting both:
 * 1. Local Ollama Daemon (http://localhost:11434)
 * 2. In-App Downloadable WebGPU SLMs via WebLLM (@mlc-ai/web-llm)
 *
 * 100% private, zero telemetry, no external API keys required.
 */

import { budgetActions, getBudgetState, type AiKey } from "./budget-store";
import { checkOllamaConnection, fetchInstalledOllamaModels, DEFAULT_OLLAMA_HOST } from "./ollama-client";
import WebLlmWorker from "./webllm.worker?worker";

export interface CuratedInAppModel {
  id: string;
  name: string;
  description: string;
  sizeMb: number;
  badge: "Fastest" | "Recommended" | "Smartest";
  vramRequiredMb: number;
}

export const CURATED_IN_APP_MODELS: CuratedInAppModel[] = [
  {
    id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    name: "SmolLM2 (360M)",
    description: "Ultra-fast and lightweight. Perfect for categorization & quick expense queries.",
    sizeMb: 195,
    badge: "Fastest",
    vramRequiredMb: 450,
  },
  {
    id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    name: "Qwen 2.5 (0.5B)",
    description: "High accuracy for structured financial data and statement parsing.",
    sizeMb: 360,
    badge: "Recommended",
    vramRequiredMb: 800,
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    name: "Llama 3.2 (1B)",
    description: "Most capable financial assistant for deep budget advice and trend analysis.",
    sizeMb: 750,
    badge: "Smartest",
    vramRequiredMb: 1500,
  },
];

export interface ModelDownloadProgress {
  progress: number; // 0 to 1
  text: string;
  loadedMb?: number;
  totalMb?: number;
}

export interface WebLLMEngine {
  chat: {
    completions: {
      create: (options: {
        messages: Array<{ role: string; content: string }>;
        stream?: boolean;
        max_tokens?: number;
        temperature?: number;
      }) => Promise<AsyncIterable<{ choices: Array<{ delta?: { content?: string } }> }>>;
    };
  };
  unload: () => Promise<void>;
}

interface NavigatorWithGPU extends Navigator {
  gpu?: {
    requestAdapter: () => Promise<unknown>;
  };
}

// Singleton WebLLM engine instance
let webllmEngineInstance: WebLLMEngine | null = null;
let currentLoadedModelId: string | null = null;

/**
 * Checks whether the current runtime environment supports WebGPU compute shaders.
 */
export async function isWebGPUSupported(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return false;
  }
  try {
    const nav = navigator as NavigatorWithGPU;
    const adapter = await nav.gpu?.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

/**
 * Checks whether a specific in-app model has already been downloaded to local cache.
 */
export async function isModelCachedLocally(modelId: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { hasModelInCache } = await import("@mlc-ai/web-llm");
    return await hasModelInCache(modelId);
  } catch {
    return false;
  }
}

/**
 * Deletes downloaded model files from CacheStorage to free up disk space.
 */
export async function deleteCachedModel(modelId: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { deleteModelAllInfoInCache } = await import("@mlc-ai/web-llm");
    await deleteModelAllInfoInCache(modelId);
    if (currentLoadedModelId === modelId && webllmEngineInstance) {
      await webllmEngineInstance.unload().catch(() => {});
      webllmEngineInstance = null;
      currentLoadedModelId = null;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Initializes or retrieves the WebLLM engine with on-demand download streaming.
 * Uses a background Web Worker so the main UI never freezes during download or shader compilation.
 */
export async function getOrLoadWebLLMEngine(
  modelId: string,
  onProgress?: (report: ModelDownloadProgress) => void
): Promise<WebLLMEngine> {
  if (webllmEngineInstance && currentLoadedModelId === modelId) {
    return webllmEngineInstance;
  }

  const { CreateWebWorkerMLCEngine, CreateMLCEngine } = await import("@mlc-ai/web-llm");

  const initProgressCallback = (report: { progress?: number; text?: string }) => {
    if (onProgress) {
      onProgress({
        progress: report.progress || 0,
        text: report.text || "Loading model...",
      });
    }
  };

  let engine: WebLLMEngine;

  try {
    // 1. Preferred: Off-thread background Web Worker (smooth 60fps UI, no window lockup)
    const worker = new WebLlmWorker();
    engine = (await CreateWebWorkerMLCEngine(worker, modelId, {
      initProgressCallback,
    })) as unknown as WebLLMEngine;
  } catch (workerErr) {
    console.warn("[WebLLM] Background worker init failed, using direct engine:", workerErr);
    // 2. Fallback: Direct main thread engine
    engine = (await CreateMLCEngine(modelId, {
      initProgressCallback,
    })) as unknown as WebLLMEngine;
  }

  webllmEngineInstance = engine;
  currentLoadedModelId = modelId;
  return engine;
}

/**
 * Runs streaming inference through the in-app WebLLM engine.
 */
export async function streamInAppChat(options: {
  modelId: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  onChunk: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const engine = await getOrLoadWebLLMEngine(options.modelId);

  const chunks = await engine.chat.completions.create({
    messages: options.messages,
    stream: true,
    max_tokens: 250,
    temperature: 0.6,
  });

  let fullReply = "";
  for await (const chunk of chunks) {
    if (options.signal?.aborted) break;
    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      fullReply += delta;
      options.onChunk(delta);
    }
  }

  return fullReply;
}

/**
 * Automatically creates or registers an In-App Offline AI key in Pacific Budget.
 */
export function configureInAppModelKey(modelId: string, setAsDefault: boolean = true): AiKey {
  const state = getBudgetState();
  const existingKey = (state.aiKeys || []).find((k) => k.provider === "webllm");
  const modelMeta = CURATED_IN_APP_MODELS.find((m) => m.id === modelId);
  const label = modelMeta ? `Offline AI (${modelMeta.name})` : `Offline AI (${modelId})`;

  if (existingKey) {
    budgetActions.updateAiKey(existingKey.id, {
      selectedModel: modelId,
      label,
    });
    if (setAsDefault) budgetActions.setDefaultAiKey(existingKey.id);
    return { ...existingKey, selectedModel: modelId, label, isDefault: setAsDefault };
  } else {
    const newKey: AiKey = {
      id: "in-app-offline-" + Math.random().toString(36).slice(2, 8),
      label,
      key: "local-in-app-webgpu",
      provider: "webllm",
      selectedModel: modelId,
      isDefault: setAsDefault,
    };
    budgetActions.addAiKey(newKey);
    if (setAsDefault) budgetActions.setDefaultAiKey(newKey.id);
    return newKey;
  }
}
