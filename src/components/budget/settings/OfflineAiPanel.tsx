import { memo, useState, useEffect, useCallback } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBudget, budgetActions, type AiKey } from "@/lib/budget-store";
import {
  checkOllamaConnection,
  fetchInstalledOllamaModels,
  configureLocalOllamaKey,
  type OllamaModelInfo,
  type OllamaStatus,
  DEFAULT_OLLAMA_HOST,
} from "@/lib/ollama-client";
import {
  CURATED_IN_APP_MODELS,
  isWebGPUSupported,
  isModelCachedLocally,
  deleteCachedModel,
  getOrLoadWebLLMEngine,
  configureInAppModelKey,
  type CuratedInAppModel,
  type ModelDownloadProgress,
} from "@/lib/offline-ai-service";
import {
  ShieldCheck,
  Cpu,
  Download,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Laptop,
  Check,
  Star,
  HardDrive,
} from "lucide-react";
import { toast } from "sonner";

export const OfflineAiPanel = memo(function OfflineAiPanel() {
  const aiKeys = useBudget((s) => s.aiKeys || []);
  const activeKey = aiKeys.find((k) => k.isDefault) || aiKeys[0] || null;

  // ── Ollama Local State ──────────────────────────────────────────────────
  const [ollamaHost, setOllamaHost] = useState(DEFAULT_OLLAMA_HOST);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [selectedOllamaModel, setSelectedOllamaModel] = useState<string>("");

  // ── In-App WebLLM Local State ───────────────────────────────────────────
  const [webGpuSupported, setWebGpuSupported] = useState<boolean | null>(null);
  const [cachedModels, setCachedModels] = useState<Record<string, boolean>>({});
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<ModelDownloadProgress | null>(null);

  // Check WebGPU support on mount
  useEffect(() => {
    isWebGPUSupported().then(setWebGpuSupported);
  }, []);

  // Check which in-app models are downloaded
  const refreshCachedModels = useCallback(async () => {
    const statusMap: Record<string, boolean> = {};
    for (const m of CURATED_IN_APP_MODELS) {
      statusMap[m.id] = await isModelCachedLocally(m.id);
    }
    setCachedModels(statusMap);
  }, []);

  useEffect(() => {
    refreshCachedModels();
  }, [refreshCachedModels]);

  // Check Ollama connection on mount or host change
  const handleCheckOllama = useCallback(async (customHost?: string) => {
    const host = customHost || ollamaHost;
    setCheckingOllama(true);
    const status = await checkOllamaConnection(host);
    setOllamaStatus(status);

    if (status.online) {
      const models = await fetchInstalledOllamaModels(host);
      setOllamaModels(models);
      if (models.length > 0 && !selectedOllamaModel) {
        setSelectedOllamaModel(models[0].name);
      }
    } else {
      setOllamaModels([]);
    }
    setCheckingOllama(false);
  }, [ollamaHost, selectedOllamaModel]);

  useEffect(() => {
    handleCheckOllama();
  }, [handleCheckOllama]);

  // Activate Local Ollama as default AI key
  const handleActivateOllama = () => {
    if (!selectedOllamaModel && ollamaModels.length > 0) {
      setSelectedOllamaModel(ollamaModels[0].name);
    }
    const chosenModel = selectedOllamaModel || ollamaModels[0]?.name || "llama3.2";
    configureLocalOllamaKey({
      host: ollamaHost,
      model: chosenModel,
      setAsDefault: true,
    });
    toast.success(`Active AI set to Local Ollama (${chosenModel})`);
  };

  // Download In-App WebLLM Model
  const handleDownloadInAppModel = async (model: CuratedInAppModel) => {
    if (downloadingModelId) return;

    setDownloadingModelId(model.id);
    setDownloadProgress({ progress: 0.05, text: "Initializing download..." });

    try {
      await getOrLoadWebLLMEngine(model.id, (report) => {
        setDownloadProgress(report);
      });

      await refreshCachedModels();
      configureInAppModelKey(model.id, true);
      toast.success(`${model.name} downloaded & set as active offline AI!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download model.");
    } finally {
      setDownloadingModelId(null);
      setDownloadProgress(null);
    }
  };

  // Delete In-App Model
  const handleDeleteInAppModel = async (modelId: string, modelName: string) => {
    const ok = await deleteCachedModel(modelId);
    if (ok) {
      toast.info(`Deleted ${modelName} files to free storage.`);
      await refreshCachedModels();
    }
  };

  // Activate an already-downloaded In-App Model
  const handleSelectDownloadedModel = (modelId: string) => {
    configureInAppModelKey(modelId, true);
    toast.success("Active AI updated.");
  };

  const isOllamaActive = activeKey?.provider === "ollama";
  const isWebLLMActive = (activeKey?.provider as string) === "webllm";

  return (
    <div className="flex flex-col gap-5">
      {/* ── Active Offline Status Banner ── */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-foreground">100% Private Offline AI</span>
              {(isOllamaActive || isWebLLMActive) && (
                <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                  Active
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {isOllamaActive
                ? `Using Local Ollama (${activeKey?.selectedModel || "llama3.2"}) on your machine. Zero cloud tokens.`
                : isWebLLMActive
                ? `Using In-App On-Device Model (${activeKey?.selectedModel || "Offline SLM"}). Zero external requests.`
                : "Choose an offline engine below so bank statements and receipts are never sent to external cloud servers."}
            </p>
          </div>
        </div>
      </div>

      {/* ── Engine 1: Local Ollama (Daemon) ── */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Laptop className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">Option A: Local Ollama (Desktop Daemon)</p>
              <p className="text-[10px] text-muted-foreground">Uses models already downloaded on your computer</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {ollamaStatus?.online ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                <CheckCircle2 className="h-3 w-3" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full border border-border">
                <AlertCircle className="h-3 w-3" /> Not Running
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <Label className="text-[11px] font-medium">Ollama Endpoint</Label>
            <div className="flex gap-2">
              <Input
                className="h-8 text-xs font-mono"
                value={ollamaHost}
                onChange={(e) => setOllamaHost(e.target.value)}
                placeholder="http://localhost:11434"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs px-2.5 shrink-0"
                onClick={() => handleCheckOllama()}
                disabled={checkingOllama}
              >
                <RefreshCw className={`h-3 w-3 ${checkingOllama ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          <div className="sm:col-span-1 space-y-1">
            <Label className="text-[11px] font-medium">Installed Model</Label>
            {ollamaModels.length > 0 ? (
              <Select
                value={selectedOllamaModel || ollamaModels[0]?.name}
                onValueChange={setSelectedOllamaModel}
              >
                <SelectTrigger className="h-8 text-xs w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-48">
                  {ollamaModels.map((m) => (
                    <SelectItem key={m.id} value={m.name} className="text-xs">
                      {m.name} {m.sizeGb ? `(${m.sizeGb})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="h-8 rounded-md border border-border/60 bg-muted/30 px-2 text-[10px] text-muted-foreground flex items-center">
                {ollamaStatus?.online ? "No models found in Ollama" : "Start Ollama on PC/Mac"}
              </div>
            )}
          </div>
        </div>

        {ollamaStatus?.online && ollamaModels.length > 0 && (
          <div className="flex items-center justify-between pt-1 border-t border-border/50">
            <p className="text-[11px] text-muted-foreground">
              Detected {ollamaModels.length} local model{ollamaModels.length > 1 ? "s" : ""}.
            </p>
            <Button
              size="sm"
              onClick={handleActivateOllama}
              className={`h-8 text-xs font-semibold rounded-xl ${
                isOllamaActive ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""
              }`}
            >
              {isOllamaActive ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1" /> Active Local AI
                </>
              ) : (
                "Set as Active AI"
              )}
            </Button>
          </div>
        )}

        {!ollamaStatus?.online && (
          <p className="text-[10px] text-muted-foreground bg-muted/40 p-2.5 rounded-xl border border-border/50">
            💡 <strong>Quick Start:</strong> Download Ollama from <code className="font-mono text-primary">ollama.com</code> and run <code className="font-mono text-primary">ollama run llama3.2</code> in your terminal. It will be instantly detected here.
          </p>
        )}
      </div>

      {/* ── Engine 2: In-App Downloadable Offline Model (WebGPU) ── */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">Option B: In-App Offline Model (WebGPU)</p>
              <p className="text-[10px] text-muted-foreground">No extra software needed. Downloads right into the app.</p>
            </div>
          </div>

          <Badge variant="outline" className="text-[9px] font-semibold text-muted-foreground">
            {webGpuSupported === null ? "Detecting GPU..." : webGpuSupported ? "WebGPU Active" : "Wasm Fallback"}
          </Badge>
        </div>

        {/* Model Download Progress Bar */}
        {downloadingModelId && downloadProgress && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3 animate-in fade-in">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary" /> Downloading Model...
              </span>
              <span className="font-mono text-primary font-bold">
                {Math.round((downloadProgress.progress || 0) * 100)}%
              </span>
            </div>
            <Progress value={Math.round((downloadProgress.progress || 0) * 100)} className="h-2" />
            <p className="text-[10px] text-muted-foreground truncate">{downloadProgress.text}</p>
          </div>
        )}

        {/* Model Cards List */}
        <div className="space-y-2.5">
          {CURATED_IN_APP_MODELS.map((model) => {
            const isCached = !!cachedModels[model.id];
            const isDownloadingThis = downloadingModelId === model.id;
            const isCurrentActive = isWebLLMActive && activeKey?.selectedModel === model.id;

            return (
              <div
                key={model.id}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                  isCurrentActive
                    ? "border-primary/50 bg-primary/5 shadow-xs"
                    : isCached
                    ? "border-border/80 bg-background/60"
                    : "border-border/50 bg-muted/20"
                }`}
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground">{model.name}</span>
                    <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4">
                      {model.sizeMb} MB
                    </Badge>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                        model.badge === "Recommended"
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                          : model.badge === "Fastest"
                          ? "bg-blue-500/20 text-blue-600 dark:text-blue-400"
                          : "bg-purple-500/20 text-purple-600 dark:text-purple-400"
                      }`}
                    >
                      {model.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{model.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isCached ? (
                    <>
                      <Button
                        size="sm"
                        variant={isCurrentActive ? "default" : "outline"}
                        className={`h-8 text-xs font-medium rounded-lg ${
                          isCurrentActive ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""
                        }`}
                        onClick={() => handleSelectDownloadedModel(model.id)}
                      >
                        {isCurrentActive ? (
                          <>
                            <Check className="h-3 w-3 mr-1" /> Active
                          </>
                        ) : (
                          "Use Model"
                        )}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive rounded-lg"
                        onClick={() => handleDeleteInAppModel(model.id, model.name)}
                        title="Delete to free storage"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold rounded-lg gap-1.5 border-primary/30 hover:bg-primary/10 text-primary"
                      onClick={() => handleDownloadInAppModel(model)}
                      disabled={!!downloadingModelId}
                    >
                      <Download className="h-3 w-3" />
                      {isDownloadingThis ? "Downloading…" : `Download (${model.sizeMb} MB)`}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
