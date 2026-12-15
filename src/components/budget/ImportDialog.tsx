/**
 * ImportDialog.tsx
 * Minimalist, user-friendly bank statement import wizard.
 * Designed for everyday users with zero technical clutter.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileText,
  Upload,
  X,
  Loader2,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Eye,
  EyeOff,
  Building2,
  Trash2,
  Info,
  Lock,
  Plus,
  Star,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  parseStatementWithAI,
  detectProvider,
  type ImportedTransaction,
  PdfPasswordRequired,
} from "@/lib/ai-import";
import { parseStatement, rowToType, rowAmount } from "@/lib/bank-parser";
import { budgetActions, useBudget, parseVatMode, type AiKey, type VatValue } from "@/lib/budget-store";
import { generateUUID } from "@/lib/uuid";
import { FALLBACK_MODELS, fetchAvailableModels } from "@/lib/ai-parser";
import { t } from "@/lib/i18n";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FileEntry {
  file: File;
  source: string;
  id: string;
}

interface ReviewRow extends ImportedTransaction {
  _id: string;
  _selected: boolean;
  _editing: boolean;
  _isDuplicate?: boolean;
}

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepDots({ step, total = 3 }: { step: number; total?: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Step ${step} of ${total}`}>
      {Array.from({ length: total }, (_, i) => i + 1).map((s) => (
        <div
          key={s}
          className={`h-1.5 rounded-full transition-all duration-300 ${
            s === step
              ? "w-6 bg-primary"
              : s < step
                ? "w-2 bg-primary/50"
                : "w-2 bg-muted-foreground/20"
          }`}
        />
      ))}
    </div>
  );
}

// ─── Step 1 — Upload PDFs (Clean & Minimalist) ────────────────────────────────

function Step1({
  files,
  setFiles,
  activeKey,
  onConfigureKey,
}: {
  files: FileEntry[];
  setFiles: (f: FileEntry[]) => void;
  activeKey: AiKey | null;
  onConfigureKey: () => void;
}) {
  const sources = useBudget((s) => s.sources);
  const aiStatementMode = useBudget((s) => s.aiStatementMode);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // State for mini dialog to add new source
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [targetFileId, setTargetFileId] = useState<string | null>(null);

  const addFiles = useCallback(
    (raw: File[]) => {
      const pdfs = raw.filter((f) => f.type === "application/pdf" || f.name.endsWith(".pdf"));
      const entries: FileEntry[] = pdfs.map((f) => ({
        file: f,
        source: "none",
        id: Math.random().toString(36).slice(2),
      }));
      setFiles([...files, ...entries]);
    },
    [files, setFiles],
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const removeFile = (id: string) => setFiles(files.filter((f) => f.id !== id));

  const updateSource = (id: string, source: string) =>
    setFiles(files.map((f) => (f.id === id ? { ...f, source } : f)));

  const handleSourceSelect = (fileId: string, val: string) => {
    if (val === "__add_new_source__") {
      setTargetFileId(fileId);
      setNewSourceName("");
      setAddSourceOpen(true);
      return;
    }
    updateSource(fileId, val);
  };

  const handleSaveNewSource = () => {
    const trimmed = newSourceName.trim();
    if (!trimmed) return;
    budgetActions.addSource(trimmed);
    if (targetFileId) {
      updateSource(targetFileId, trimmed);
    }
    toast.success(`Source "${trimmed}" added`);
    setAddSourceOpen(false);
    setNewSourceName("");
    setTargetFileId(null);
  };

  const hasFiles = files.length > 0;

  return (
    <div className="space-y-3">
      {/* Mini dialog for adding a new bank source */}
      <Dialog open={addSourceOpen} onOpenChange={setAddSourceOpen}>
        <DialogContent className="sm:max-w-[360px] p-4 rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
              <Building2 className="h-4 w-4 text-primary" />
              Add New Bank Source
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2.5 py-1">
            <div className="space-y-1">
              <Label htmlFor="import-source-name" className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Source / Account Name
              </Label>
              <Input
                id="import-source-name"
                placeholder="e.g. GTBank, Chase, Apple Card"
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveNewSource();
                  }
                }}
                autoFocus
                className="h-9 text-xs rounded-lg"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setAddSourceOpen(false)}>
              {t("actions.cancel", appLanguage)}
            </Button>
            <Button size="sm" className="h-8 text-xs" onClick={handleSaveNewSource} disabled={!newSourceName.trim()}>
              {t("actions.save", appLanguage)}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dynamic Drop zone: clean and inviting */}
      {!hasFiles ? (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`group relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-7 px-4 text-center transition-all ${
            dragging
              ? "border-primary bg-primary/10 scale-[1.01]"
              : "border-border/80 hover:border-primary/50 hover:bg-muted/30 bg-card/50"
          }`}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
          aria-label="Upload PDF bank statements"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary group-hover:scale-105 transition-transform">
            <Upload className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-xs sm:text-sm text-foreground">{t("bankImport.dropHere", appLanguage)}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {t("bankImport.dropSub", appLanguage)}
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => addFiles(Array.from(e.target.files ?? []))}
          />
        </div>
      ) : (
        /* Compact drop strip when files are already present */
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex items-center justify-center gap-2 rounded-lg border border-dashed py-2 px-3 text-center cursor-pointer transition-all ${
            dragging
              ? "border-primary bg-primary/10"
              : "border-border/80 hover:border-primary/50 hover:bg-muted/30 bg-muted/20"
          }`}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5 text-primary shrink-0" />
          <span className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
            Drop more statements or <span className="text-primary underline">browse files</span>
          </span>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => addFiles(Array.from(e.target.files ?? []))}
          />
        </div>
      )}

      {/* ── Files List & Minimalist Options ── */}
      {hasFiles && (
        <div className="space-y-2.5">
          {/* File list header & items */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground px-0.5">
              <span>{t("bankImport.selectedFiles", appLanguage, { count: String(files.length) })}</span>
              <button
                type="button"
                onClick={() => setFiles([])}
                className="text-[10px] text-destructive hover:underline font-normal cursor-pointer"
              >
                {t("bankImport.clearAll", appLanguage)}
              </button>
            </div>
            <div className="space-y-1.5 max-h-28 overflow-y-auto pr-0.5">
              {files.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-2 rounded-lg border border-border/80 bg-card p-1.5 sm:p-2 shadow-2xs"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">
                      {entry.file.name}
                    </p>
                    <p className="text-[9px] text-muted-foreground font-mono">
                      {(entry.file.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Select value={entry.source} onValueChange={(v) => handleSourceSelect(entry.id, v)}>
                      <SelectTrigger className="h-6.5 w-[115px] sm:w-[130px] text-[11px] px-2 bg-background border-border">
                        <SelectValue placeholder="Source" />
                      </SelectTrigger>
                      <SelectContent className="max-h-52 rounded-xl shadow-lg">
                        <SelectItem value="none">None</SelectItem>
                        {(sources || []).map((s) => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                        <SelectItem
                          value="__add_new_source__"
                          className="text-primary font-semibold border-t border-border/60 mt-1 pt-1 cursor-pointer focus:bg-primary/10"
                        >
                          <span className="flex items-center gap-1">
                            <Plus className="h-3 w-3" />
                            Add Source...
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <button
                      onClick={() => removeFile(entry.id)}
                      className="rounded p-1 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                      aria-label={`Remove ${entry.file.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ── Minimalist Mode Bar ── */}
          <div className="rounded-xl border border-border/80 bg-card/60 p-2 sm:p-2.5 flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-1 p-0.5 rounded-lg border border-border/70 bg-muted/40 text-xs">
              <button
                type="button"
                onClick={() => budgetActions.setAiStatementMode("always")}
                className={`px-2.5 py-1 text-xs rounded-md font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  aiStatementMode === "always"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sparkles className="h-3 w-3" /> AI Smart Import
              </button>
              <button
                type="button"
                onClick={() => budgetActions.setAiStatementMode("local")}
                className={`px-2.5 py-1 text-xs rounded-md font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  aiStatementMode !== "always"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ShieldCheck className="h-3 w-3" /> Offline Import
              </button>
            </div>

            {aiStatementMode === "always" ? (
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {activeKey ? (
                  <span className="flex items-center gap-1 text-primary font-medium text-xs">
                    <Sparkles className="h-3 w-3" />
                    <span>{activeKey.label || activeKey.provider}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onConfigureKey}
                    className="text-primary hover:underline text-[11px] font-medium cursor-pointer"
                  >
                    + Set Up AI
                  </button>
                )}
                {activeKey && (
                  <button
                    type="button"
                    onClick={onConfigureKey}
                    className="text-muted-foreground hover:text-foreground hover:underline text-[10px] ml-0.5 cursor-pointer"
                  >
                    (change)
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                Fast & Private
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Step 2 — AI Config ───────────────────────────────────────────────────────

const PROVIDER_INFO = {
  grok: {
    name: "x.ai Grok",
    placeholder: "xai-••••••••••••••••••••••••••••••",
    helpUrl: "https://console.x.ai",
    consoleName: "console.x.ai",
    info: "Stored locally in your browser and sent directly to x.ai.",
  },
  openai: {
    name: "OpenAI",
    placeholder: "sk-••••••••••••••••••••••••••••••",
    helpUrl: "https://platform.openai.com/api-keys",
    consoleName: "platform.openai.com",
    info: "Stored locally in your browser and sent directly to OpenAI.",
  },
  gemini: {
    name: "Google Gemini",
    placeholder: "AIzaSy••••••••••••••••••••••••••••••",
    helpUrl: "https://aistudio.google.com",
    consoleName: "aistudio.google.com",
    info: "Stored locally in your browser and sent directly to Google.",
  },
  anthropic: {
    name: "Anthropic Claude",
    placeholder: "sk-ant-••••••••••••••••••••••••••••••",
    helpUrl: "https://console.anthropic.com",
    consoleName: "console.anthropic.com",
    info: "Stored locally in your browser and sent directly to Anthropic.",
  },
  groq: {
    name: "Groq",
    placeholder: "gsk_••••••••••••••••••••••••••••••",
    helpUrl: "https://console.groq.com",
    consoleName: "console.groq.com",
    info: "Free ultra-fast AI key from console.groq.com.",
  },
  ollama: {
    name: "Local Ollama",
    placeholder: "http://localhost:11434",
    helpUrl: "https://ollama.com",
    consoleName: "Local Desktop Daemon",
    info: "100% Offline. Queries execute locally on your computer with zero cloud egress.",
  },
  webllm: {
    name: "In-App Offline AI",
    placeholder: "local-in-app-webgpu",
    helpUrl: "https://webllm.mlc.ai",
    consoleName: "On-Device WebGPU SLM",
    info: "100% Offline. Runs inside device memory with zero network requests.",
  },
  unknown: {
    name: "AI Provider",
    placeholder: "Enter your API key...",
    helpUrl: "your provider's console",
    consoleName: "Provider Console",
    info: "Stored locally in your browser and sent directly to your AI provider.",
  },
};

function Step2({
  apiKey,
  setApiKey,
  activeKeyId,
  setActiveKeyId,
  activeModel,
  setActiveModel,
  aiKeys,
}: {
  apiKey: string;
  setApiKey: (k: string) => void;
  activeKeyId: string | null;
  setActiveKeyId: (id: string) => void;
  activeModel: string;
  setActiveModel: (m: string) => void;
  aiKeys: AiKey[];
}) {
  const [view, setView] = useState<"select" | "add">(aiKeys.length > 0 ? "select" : "add");

  // New key form state
  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [newSelectedModel, setNewSelectedModel] = useState("");
  const [liveModels, setLiveModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const currentKeyInput = newKey || apiKey;
  const detectedProv = detectProvider(currentKeyInput);
  const info = PROVIDER_INFO[detectedProv as keyof typeof PROVIDER_INFO] || PROVIDER_INFO.unknown;

  useEffect(() => {
    if (currentKeyInput.trim().length > 10 && detectedProv !== "unknown") {
      setLoadingModels(true);
      fetchAvailableModels(currentKeyInput.trim(), detectedProv as any).then((models) => {
        setLiveModels(models || []);
        if (models && models.length > 0 && !newSelectedModel) {
          setNewSelectedModel(models[0]);
        }
        setLoadingModels(false);
      });
    } else {
      setLiveModels([]);
    }
  }, [currentKeyInput, detectedProv]);

  const handleSaveNewKey = () => {
    const keyToSave = (newKey || apiKey).trim();
    if (keyToSave.length > 10 || detectProvider(keyToSave) === "ollama") {
      const prov = detectProvider(keyToSave);
      const newId = generateUUID();
      const pName = PROVIDER_INFO[prov as keyof typeof PROVIDER_INFO]?.name || prov;
      const label = newLabel.trim() || `${pName} Key`;
      
      budgetActions.addAiKey({
        id: newId,
        label,
        key: keyToSave,
        provider: prov as any,
        isDefault: aiKeys.length === 0,
        selectedModel: newSelectedModel || undefined,
      });

      setActiveKeyId(newId);
      setActiveModel(newSelectedModel || "");
      setApiKey(keyToSave);
      toast.success(`Saved AI key "${label}"`);

      setNewKey("");
      setNewLabel("");
      setNewSelectedModel("");
      setView("select");
    }
  };

  const activeKey = aiKeys.find((k) => k.id === activeKeyId) || aiKeys[0];
  const activeKeyProvider = activeKey ? detectProvider(activeKey.key) : "unknown";
  const activeInfo = PROVIDER_INFO[activeKeyProvider as keyof typeof PROVIDER_INFO] || PROVIDER_INFO.unknown;

  const [activeKeyLiveModels, setActiveKeyLiveModels] = useState<string[]>([]);

  useEffect(() => {
    if (activeKey?.key && activeKeyProvider !== "unknown") {
      fetchAvailableModels(activeKey.key, activeKeyProvider as any).then((models) => {
        if (models && models.length > 0) {
          setActiveKeyLiveModels(models);
        }
      });
    }
  }, [activeKey?.id, activeKey?.key, activeKeyProvider]);

  const activeKeyAvailableModels = useMemo(() => {
    const fallbacks = FALLBACK_MODELS[activeKeyProvider] || [];
    return Array.from(new Set([...activeKeyLiveModels, ...fallbacks]));
  }, [activeKeyLiveModels, activeKeyProvider]);

  const newKeyAvailableModels = useMemo(() => {
    const fallbacks = FALLBACK_MODELS[detectedProv] || [];
    return Array.from(new Set([...liveModels, ...fallbacks]));
  }, [liveModels, detectedProv]);

  return (
    <div className="space-y-3">
      {aiKeys.length > 0 && (
        <div className="flex items-center justify-between border-b border-border pb-1.5">
          <span className="text-xs font-semibold text-foreground">AI Key Management</span>
          <div className="flex rounded-lg border border-border overflow-hidden h-6.5 text-[11px]">
            <button
              type="button"
              onClick={() => setView("select")}
              className={`px-2 transition-colors font-medium cursor-pointer ${view === "select" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/40"}`}
            >
              Saved Keys ({aiKeys.length})
            </button>
            <button
              type="button"
              onClick={() => setView("add")}
              className={`px-2 transition-colors font-medium flex items-center gap-1 cursor-pointer ${view === "add" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/40"}`}
            >
              <Plus className="h-2.5 w-2.5" /> Add Key
            </button>
          </div>
        </div>
      )}

      {view === "select" && aiKeys.length > 0 && (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <Label className="text-[11px] font-semibold text-muted-foreground">Select Active AI Key</Label>
            <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
              {aiKeys.map((k) => {
                const isSelected = k.id === activeKeyId;
                const prov = detectProvider(k.key);
                const pInfo = PROVIDER_INFO[prov as keyof typeof PROVIDER_INFO] || PROVIDER_INFO.unknown;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => {
                      setActiveKeyId(k.id);
                      setActiveModel(k.selectedModel || "");
                      setApiKey(k.key);
                    }}
                    className={`w-full flex items-center justify-between p-2 rounded-lg border text-left text-xs transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary bg-primary/10 shadow-2xs"
                        : "border-border/80 bg-background hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`h-2 w-2 rounded-full shrink-0 ${isSelected ? "bg-primary" : "bg-muted-foreground/40"}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-foreground truncate text-xs">{k.label}</span>
                          {k.isDefault && <Star className="h-2.5 w-2.5 text-amber-400 fill-amber-400 shrink-0" />}
                          {(prov === "ollama" || prov === "webllm") && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded shrink-0">
                              <ShieldCheck className="h-2.5 w-2.5" /> Offline
                            </span>
                          )}
                        </div>
                        <p className="text-[9px] text-muted-foreground truncate font-mono">
                          {prov === "ollama" ? "http://localhost:11434" : prov === "webllm" ? "On-Device WebGPU SLM" : `${k.key.substring(0, 8)}••••••••`}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[9px] shrink-0 font-medium py-0 ${
                        prov === "ollama" || prov === "webllm"
                          ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                          : ""
                      }`}
                    >
                      {pInfo.name}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>

          {activeKey && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground text-[11px]">Active Configuration</span>
                <Badge variant="secondary" className="text-[9px] py-0">{activeInfo.name}</Badge>
              </div>
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground">Model</Label>
                <Select
                  value={activeModel || "default"}
                  onValueChange={(v) => setActiveModel(v === "default" ? "" : v)}
                >
                  <SelectTrigger className="h-7 text-xs bg-background">
                    <SelectValue placeholder="Provider Default" />
                  </SelectTrigger>
                  <SelectContent className="max-h-52 overflow-y-auto" position="popper" side="top" align="end">
                    <SelectItem value="default" className="text-xs">Provider Default (Recommended)</SelectItem>
                    {activeKeyAvailableModels.map((m: string) => (
                      <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </div>
      )}

      {(view === "add" || aiKeys.length === 0) && (
        <div className="space-y-2.5">
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-2 flex gap-2 text-[11px] text-muted-foreground">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
            <span>{info.info}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="ai-key-label" className="text-[11px] font-semibold">Key Label (Optional)</Label>
              <Input
                id="ai-key-label"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Google Gemini Key"
                className="h-7.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ai-key-provider" className="text-[11px] font-semibold">Detected Provider</Label>
              <div className="h-7.5 rounded-md border border-border bg-muted/30 px-2.5 flex items-center justify-between text-xs">
                <span className="font-medium text-xs">{info.name}</span>
                {detectedProv !== "unknown" && (
                  <Badge variant="outline" className="text-[9px] bg-primary/10 text-primary border-primary/30 py-0">
                    Detected
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="ai-api-key" className="text-[11px] font-semibold">{info.name} API Key</Label>
            <div className="relative">
              <Input
                id="ai-api-key"
                type={showKey ? "text" : "password"}
                value={newKey || apiKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewKey(val);
                  setApiKey(val);
                }}
                placeholder={info.placeholder}
                className="pr-9 font-mono text-xs h-7.5"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              onClick={handleSaveNewKey}
              disabled={currentKeyInput.trim().length <= 10}
              className="h-7.5 text-xs gap-1.5 flex-1"
            >
              <Plus className="h-3 w-3" /> Save Key
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-2 space-y-1 text-[11px]">
            <p className="font-medium text-foreground">Get your API key:</p>
            {info.helpUrl && (
              <div>
                <a
                  href={info.helpUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                >
                  Open {info.consoleName || info.name + " Console"} <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Step 3 — Review ─────────────────────────────────────────────────────────

function ReviewRowItem({
  row,
  categories,
  vatEnabledTypes,
  onToggle,
  onUpdate,
}: {
  row: ReviewRow;
  categories: string[];
  vatEnabledTypes?: Record<string, boolean>;
  onToggle: () => void;
  onUpdate: (patch: Partial<ReviewRow>) => void;
}) {
  const isVatEnabledForThisType = !!vatEnabledTypes?.[row.type];

  return (
    <div
      className={`rounded-lg border p-2 sm:p-2.5 transition-colors ${
        row._selected ? "border-border/80 bg-card shadow-2xs" : "border-transparent bg-muted/20 opacity-50"
      }`}
    >
      <div className="flex items-start gap-2">
        {/* Checkbox */}
        <button
          onClick={onToggle}
          className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer ${
            row._selected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/40 hover:border-primary/60"
          }`}
          aria-label={row._selected ? "Deselect transaction" : "Select transaction"}
        >
          {row._selected && (
            <svg viewBox="0 0 12 10" className="h-2.5 w-2.5 fill-current">
              <polyline points="1,5 4,9 11,1" strokeWidth="2" stroke="currentColor" fill="none" />
            </svg>
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Row 1: name + type badge + duplicate badge */}
          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
            <Input
              value={row.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="h-6.5 flex-1 min-w-[140px] text-xs font-medium"
              aria-label="Transaction description"
            />
            {row._isDuplicate && (
              <Badge variant="outline" className="h-6 px-1.5 text-[9px] text-amber-600 border-amber-400/40 bg-amber-50 dark:bg-amber-950/20 shrink-0 font-medium flex items-center gap-1">
                <AlertCircle className="h-3 w-3 shrink-0" /> Duplicate
              </Badge>
            )}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const nextType = row.type === "income" ? "expense" : "income";
                  onUpdate({
                    type: nextType,
                    vat: !!vatEnabledTypes?.[nextType] ? "add" : "no",
                  });
                }}
                className={`h-6 rounded border px-1.5 text-[10px] font-semibold transition-colors shrink-0 cursor-pointer ${
                  row.type === "income"
                    ? "border-success/40 bg-success/10 text-success hover:bg-success/15"
                    : "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                }`}
              >
                {row.type === "income" ? "+ Income" : "− Expense"}
              </button>
              {isVatEnabledForThisType && (
                <Select
                  value={parseVatMode(row.vat)}
                  onValueChange={(v) => onUpdate({ vat: v as VatValue })}
                >
                  <SelectTrigger className="h-6 text-[10px] px-1.5 bg-background border-border shrink-0 font-medium">
                    <SelectValue placeholder="VAT" />
                  </SelectTrigger>
                  <SelectContent side="top">
                    <SelectItem value="no" className="text-xs">No VAT</SelectItem>
                    <SelectItem value="yes" className="text-xs">+ VAT</SelectItem>
                    <SelectItem value="add" className="text-xs">Inc. VAT</SelectItem>
                    {row.type === "expense" && (
                      <SelectItem value="reverse" className="text-xs">Self-Tax</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {/* Row 2: date + category + amount */}
          <div className="grid grid-cols-3 gap-1.5">
            <Input
              type="date"
              value={row.date}
              onChange={(e) => onUpdate({ date: e.target.value })}
              className="h-6.5 text-[11px] col-span-1 px-1.5"
              aria-label="Transaction date"
            />
            <Select
              value={row.category}
              onValueChange={(v) => onUpdate({ category: v })}
            >
              <SelectTrigger className="col-span-1 h-6.5 text-[11px] px-1.5 py-0 border border-input bg-background">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent className="max-h-52">
                <SelectItem value="Uncategorised" className="text-xs">Uncategorised</SelectItem>
                <div className="my-1 border-t border-border" />
                {categories.map((c) => (
                  <SelectItem key={c} value={c} className="text-xs">
                    {c}
                  </SelectItem>
                ))}
                {row.category && row.category !== "Uncategorised" && !categories.includes(row.category) && (
                  <SelectItem value={row.category} className="text-xs">{row.category}</SelectItem>
                )}
              </SelectContent>
            </Select>
            <Input
              type="number"
              value={row.amount}
              onChange={(e) => onUpdate({ amount: Math.abs(parseFloat(e.target.value) || 0) })}
              className="h-6.5 text-xs font-mono col-span-1 px-2 font-semibold text-right"
              aria-label="Transaction amount"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Dialog ──────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialFile?: File | null;
}

export function ImportDialog({ open, onOpenChange, initialFile }: Props) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const sources = useBudget((s) => s.sources);
  const aiConfig = useBudget((s) => s.aiConfig);
  const aiKeys = useBudget((s) => s.aiKeys);
  const aiStatementMode = useBudget((s) => s.aiStatementMode);
  const incomeCategories = useBudget((s) => s.incomeCategories);
  const expenseCategories = useBudget((s) => s.expenseCategories);
  const vatEnabledTypes = useBudget((s) => s.vatEnabledTypes);
  const vatCategories = useBudget((s) => s.vatCategories);
  const transactions = useBudget((s) => s.transactions);

  const defaultAiKey =
    (aiKeys || []).find((k) => k.isDefault) ??
    (aiKeys || [])[0] ??
    null;
  const defaultApiKey = aiConfig?.apiKey?.trim()
    ? aiConfig.apiKey
    : (defaultAiKey?.key ?? "");

  const hasKey = !!defaultApiKey.trim();

  // Step
  const [step, setStep] = useState(1);

  const [files, setFiles] = useState<FileEntry[]>([]);

  useEffect(() => {
    if (open && initialFile) {
      setFiles([{ file: initialFile, source: sources[0] || "", id: generateUUID() }]);
    }
  }, [open, initialFile, sources]);

  // AI Config Selection
  const [activeKeyId, setActiveKeyId] = useState<string | null>(defaultAiKey?.id || null);
  const [activeModel, setActiveModel] = useState<string>(defaultAiKey?.selectedModel || "");

  useEffect(() => {
    if (defaultAiKey?.id && (!activeKeyId || !aiKeys.some(k => k.id === activeKeyId))) {
      setActiveKeyId(defaultAiKey.id);
      setActiveModel(defaultAiKey.selectedModel || "");
      setApiKey(defaultAiKey.key || "");
    }
  }, [defaultAiKey, activeKeyId, aiKeys]);

  const activeKey = (aiKeys || []).find(k => k.id === activeKeyId) || defaultAiKey;

  // Step 2: AI config (pre-fill from defaultApiKey)
  const [apiKey, setApiKey] = useState(defaultApiKey || "");

  // Step 3: review
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);
  const [importDone, setImportDone] = useState(false);
  const [importCount, setImportCount] = useState(0);
  const cancelRef = useRef(false);

  // Password prompt state for encrypted PDFs
  const [pdfPrompt, setPdfPrompt] = useState<{
    fileName: string;
    resolve: (pw: string | null) => void;
    isIncorrect: boolean;
  } | null>(null);
  const [pdfPasswordInput, setPdfPasswordInput] = useState("");

  const reset = () => {
    setStep(1);
    setFiles([]);
    setApiKey(defaultApiKey || "");
    setRows([]);
    setLoading(false);
    setError(null);
    setProgress("");
    setProgressPercent(0);
    setImportDone(false);
    setImportCount(0);
    setPdfPrompt(null);
    setPdfPasswordInput("");
  };

  const handleClose = (o: boolean) => {
    if (!o) reset();
    onOpenChange(o);
  };

  // Trigger parse — called from step 1 or step 2
  const runParse = async () => {
    cancelRef.current = false;
    const effectiveKey = activeKey?.key || apiKey.trim() || aiKeys?.[0]?.key || defaultApiKey || "";
    const effectiveProvider = activeKey?.provider || (effectiveKey ? detectProvider(effectiveKey) : "auto");
    const effectiveModel = activeModel || undefined;

    const shouldUseAi = Boolean(
      effectiveKey &&
      aiStatementMode !== "local" &&
      aiStatementMode !== "off"
    );

    if (aiStatementMode === "always" && !effectiveKey) {
      setError("No AI API key found. Please enter your API key.");
      if (step !== 2) setStep(2);
      return;
    }
    if (files.length === 0) {
      setError("Please add at least one PDF file.");
      return;
    }

    if (effectiveKey) {
      budgetActions.setGrokKey(effectiveKey);
    }

    setLoading(true);
    setError(null);
    const collected: ReviewRow[] = [];

    for (let i = 0; i < files.length; i++) {
      if (cancelRef.current) {
        setLoading(false);
        setProgress("");
        setProgressPercent(0);
        setError("Parsing stopped by user.");
        return;
      }
      const entry = files[i];
      setProgress(`Reading transactions from "${entry.file.name}"…`);
      setProgressPercent(0);
      let password: string | undefined;
      let retrying = false;
      while (true) {
        try {
          if (!shouldUseAi) {
            const result = await parseStatement(entry.file, password);
            result.rows.forEach((r) => {
              const type = rowToType(r);
              const amount = rowAmount(r);
              const name = r.description || "Bank Transaction";
              const date = r.date || new Date().toISOString().split("T")[0];
              const isDuplicate = transactions.some(
                (existing) =>
                  existing.date === date &&
                  existing.name.toLowerCase().trim() === name.toLowerCase().trim() &&
                  existing.amount === amount
              );
              const category = r.category || (type === "income" ? "Other Income" : "Other Miscellaneous");
              const isVatTypeEnabled = !!vatEnabledTypes?.[type];
              const isCatVatEnabled = vatCategories?.[`${type}:${category}`];
              const vat = isVatTypeEnabled || !!isCatVatEnabled;
              collected.push({
                type,
                date,
                name,
                category,
                amount,
                vat,
                source: entry.source === "none" ? undefined : entry.source,
                _id: Math.random().toString(36).slice(2),
                _selected: !isDuplicate,
                _editing: false,
                _isDuplicate: isDuplicate,
              });
            });
            break;
          }

          const result = await parseStatementWithAI(entry.file, {
            apiKey: effectiveKey,
            provider: effectiveProvider,
            model: effectiveModel,
            source: entry.source === "none" ? undefined : entry.source,
            password,
            incomeCategories: incomeCategories,
            expenseCategories: expenseCategories,
            onProgress: setProgressPercent,
          });

          if (cancelRef.current) {
            setLoading(false);
            setProgress("");
            setError("Parsing stopped by user.");
            return;
          }

          result.transactions.forEach((t) => {
            const isDuplicate = transactions.some(
              (existing) =>
                existing.date === t.date &&
                existing.name.toLowerCase().trim() === t.name.toLowerCase().trim() &&
                existing.amount === t.amount
            );
            const isVatTypeEnabled = !!vatEnabledTypes?.[t.type];
            const isCatVatEnabled = vatCategories?.[`${t.type}:${t.category}`];
            const vat = t.vat ?? (isVatTypeEnabled || !!isCatVatEnabled);
            collected.push({
              ...t,
              vat,
              _id: Math.random().toString(36).slice(2),
              _selected: !isDuplicate,
              _editing: false,
              _isDuplicate: isDuplicate,
            });
          });
          break;
        } catch (e) {
          if (e instanceof PdfPasswordRequired) {
            const enteredPassword = await new Promise<string | null>((resolve) => {
              setPdfPasswordInput("");
              setPdfPrompt({
                fileName: entry.file.name,
                resolve,
                isIncorrect: retrying && e.isIncorrect,
              });
            });
            setPdfPrompt(null);
            if (!enteredPassword) {
              break;
            }
            password = enteredPassword;
            retrying = true;
            continue;
          }
          setError(e instanceof Error ? e.message : `Failed to parse ${entry.file.name}`);
          setLoading(false);
          setProgress("");
          return;
        }
      }
    }

    setLoading(false);
    setProgress("");
    setRows(collected);
    setStep(3);
  };

  // Import selected rows
  const doImport = () => {
    const selected = rows.filter((r) => r._selected);
    if (selected.length === 0) return;

    const txs = selected.map(({ _id: _i, _selected: _s, _editing: _e, ...tx }) => tx);
    budgetActions.bulkAddTransactions(txs);
    setImportCount(selected.length);
    setImportDone(true);
  };

  const toggleRow = (id: string) =>
    setRows((prev) =>
      prev.map((r) => (r._id === id ? { ...r, _selected: !r._selected } : r)),
    );

  const updateRow = (id: string, patch: Partial<ReviewRow>) =>
    setRows((prev) => prev.map((r) => (r._id === id ? { ...r, ...patch } : r)));

  const selectedCount = rows.filter((r) => r._selected).length;
  const totalSteps = (hasKey || aiStatementMode === "local" || aiStatementMode === "hybrid") ? 2 : 3;
  const displayCurrentStep = step === 3 ? totalSteps : step;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="flex flex-col gap-0 p-0 w-[94vw] sm:w-[560px] md:w-[600px] max-w-[620px] max-h-[88vh] sm:max-h-[82vh] rounded-2xl border border-border/80 bg-card/95 backdrop-blur-md shadow-2xl overflow-hidden [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        {/* Compact Header */}
        <DialogHeader className="flex-none px-4 py-3 sm:px-5 border-b border-border/80 text-left bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div>
                <DialogTitle className="text-sm sm:text-base font-bold text-foreground leading-tight">
                  {t("bankImport.title", appLanguage)}
                </DialogTitle>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {!importDone && (
                <StepDots step={displayCurrentStep} total={totalSteps} />
              )}
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="h-6.5 w-6.5 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* ── Scrollable Body ── */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 py-3 sm:px-5">
          {/* ── Step 1 ── */}
          {step === 1 && (
            <div className="space-y-3">
              <Step1
                files={files}
                setFiles={setFiles}
                activeKey={activeKey || null}
                onConfigureKey={() => setStep(2)}
              />
            </div>
          )}

          {/* ── Step 2 ── */}
          {step === 2 && (
            <div className="space-y-2.5">
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-foreground">{t("bankImport.configTitle", appLanguage)}</h3>
                <p className="text-[11px] text-muted-foreground">
                  {t("bankImport.configSub", appLanguage)}
                </p>
              </div>
              <Step2
                apiKey={apiKey}
                setApiKey={setApiKey}
                activeKeyId={activeKeyId}
                setActiveKeyId={setActiveKeyId}
                activeModel={activeModel}
                setActiveModel={setActiveModel}
                aiKeys={aiKeys || []}
              />
            </div>
          )}

          {/* ── Step 3 — Review list ── */}
          {step === 3 && !importDone && (
            <div className="flex-1 min-h-0 flex flex-col gap-2">
              {/* Sub-header row */}
              <div className="flex-none flex items-center justify-between">
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-foreground">{t("bankImport.reviewTitle", appLanguage)}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {t("bankImport.reviewSub", appLanguage, { found: String(rows.length), selected: String(selectedCount) })}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6.5 text-[11px] px-2 cursor-pointer"
                    onClick={() => setRows((p) => p.map((r) => ({ ...r, _selected: true })))}
                  >
                    {t("bankImport.selectAll", appLanguage)}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6.5 text-[11px] px-2 cursor-pointer"
                    onClick={() => setRows((p) => p.map((r) => ({ ...r, _selected: false })))}
                  >
                    {t("bankImport.selectNone", appLanguage)}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6.5 w-6.5 p-0 text-destructive hover:text-destructive cursor-pointer"
                    onClick={() => setRows((p) => p.filter((r) => r._selected))}
                    title="Remove unselected"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {/* Transaction list */}
              {rows.length === 0 ? (
                <div className="flex-1 py-8 flex flex-col items-center justify-center gap-2 text-center">
                  <AlertCircle className="h-6 w-6 text-muted-foreground/50" />
                  <p className="text-xs text-muted-foreground max-w-[280px]">
                    No transactions were extracted. The PDF may be image-based or password protected.
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 max-h-[48vh]">
                  {rows.map((row) => (
                    <ReviewRowItem
                      key={row._id}
                      row={row}
                      categories={row.type === "income" ? incomeCategories : expenseCategories}
                      vatEnabledTypes={vatEnabledTypes}
                      onToggle={() => toggleRow(row._id)}
                      onUpdate={(patch) => updateRow(row._id, patch)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Import success ── */}
          {importDone && (
            <div className="flex-1 py-6 flex flex-col items-center justify-center gap-3 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15">
                <CheckCircle2 className="h-6 w-6 text-success" />
              </div>
              <div>
                <p className="text-sm sm:text-base font-semibold text-foreground">
                  {importCount} transaction{importCount !== 1 ? "s" : ""} imported!
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Your dashboard and charts are already updated.
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => { reset(); onOpenChange(false); }}
                className="mt-1 h-8 px-5 text-xs cursor-pointer"
              >
                Done
              </Button>
            </div>
          )}

          {/* Error notice with decision options */}
          {error && !pdfPrompt && (
            <div className="flex-none mt-2 flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive max-w-full overflow-hidden shadow-xs">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-semibold text-xs text-foreground">AI Extraction Error</p>
                  <p className="text-[11px] text-muted-foreground break-words whitespace-pre-wrap">{error}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-destructive/20">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => { setError(null); setStep(2); }}
                  className="h-7 text-xs gap-1.5 cursor-pointer bg-background"
                >
                  <Sparkles className="h-3 w-3 text-primary" /> Configure AI Key / Model
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    budgetActions.setAiStatementMode("local");
                    setError(null);
                    setTimeout(() => {
                      runParse();
                    }, 50);
                  }}
                  className="h-7 text-xs gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Switch to Offline Import
                </Button>
                <Button
                  size="sm"
                  onClick={() => { setError(null); runParse(); }}
                  className="h-7 text-xs gap-1 cursor-pointer ml-auto"
                >
                  Retry
                </Button>
              </div>
            </div>
          )}

          {/* Password Prompt */}
          {pdfPrompt && (
            <div className="flex-none mt-2 rounded-xl border border-amber-400/30 bg-amber-50 dark:bg-amber-950/20 p-3 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15">
                  <Lock className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">Password Protected PDF</p>
                  <p className="text-[10px] text-muted-foreground truncate">{pdfPrompt.fileName}</p>
                </div>
              </div>
              {pdfPrompt.isIncorrect && (
                <p className="flex items-center gap-1 text-[11px] text-destructive">
                  <AlertCircle className="h-3 w-3 shrink-0" /> Incorrect password — try again.
                </p>
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pdfPasswordInput.trim()) pdfPrompt.resolve(pdfPasswordInput.trim());
                }}
              >
                <Input
                  id="import-pdf-password"
                  type="password"
                  autoFocus
                  placeholder="PDF password"
                  value={pdfPasswordInput}
                  onChange={(e) => setPdfPasswordInput(e.target.value)}
                  className="h-7.5 flex-1 text-xs"
                  autoComplete="current-password"
                />
                <Button
                  type="submit"
                  disabled={!pdfPasswordInput.trim()}
                  size="sm"
                  className="h-7.5 text-xs gap-1 cursor-pointer"
                >
                  <Lock className="h-3 w-3" /> Unlock
                </Button>
              </form>
              <button
                type="button"
                className="text-[10px] text-muted-foreground hover:text-foreground underline self-start cursor-pointer"
                onClick={() => pdfPrompt.resolve(null)}
              >
                Skip this file
              </button>
            </div>
          )}

          {/* Minimalist Inline Parsing Progress */}
          {loading && (
            <div className="flex-none mt-2 flex flex-col gap-1.5 rounded-lg bg-muted/40 p-2.5 text-xs text-muted-foreground border border-border/40">
              <div className="flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                <span className="font-medium text-foreground text-[11px] truncate">{progress || "Reading transactions..."}</span>
                {progressPercent > 0 && <span className="ml-auto font-mono text-[10px] font-semibold text-primary">{progressPercent}%</span>}
              </div>
              <div className="h-1 w-full bg-secondary overflow-hidden rounded-full">
                <div 
                  className="h-full bg-primary transition-all duration-300 ease-out" 
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        {!importDone && (
          <div className="flex items-center justify-between border-t border-border/80 px-4 py-2.5 sm:px-5 bg-muted/10">
            <Button
              variant="ghost"
              size="sm"
              className="h-7.5 text-xs cursor-pointer"
              onClick={() => {
                if (loading) {
                  cancelRef.current = true;
                } else if (step === 1) {
                  handleClose(false);
                } else if (step === 3 && (hasKey || aiStatementMode === "local" || aiStatementMode === "hybrid")) {
                  setStep(1);
                } else {
                  setStep((s) => s - 1);
                }
              }}
            >
              {loading ? (
                t("actions.close", appLanguage)
              ) : step === 1 ? (
                t("actions.cancel", appLanguage)
              ) : (
                <>
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" /> {t("bankImport.back", appLanguage)}
                </>
              )}
            </Button>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground hidden sm:inline">
                {t("bankImport.stepCounter", appLanguage, {
                  current: String(displayCurrentStep),
                  total: String(totalSteps)
                })}
              </span>
              {step === 1 && (
                (aiStatementMode === "local" || aiStatementMode === "hybrid") ? (
                  <Button size="sm" className="h-7.5 text-xs gap-1.5 cursor-pointer" onClick={runParse} disabled={loading || files.length === 0}>
                    {loading ? (
                      <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading Statement...</>
                    ) : (
                      <><ShieldCheck className="h-3.5 w-3.5" /> Parse Statement</>
                    )}
                  </Button>
                ) : hasKey ? (
                  <Button size="sm" className="h-7.5 text-xs gap-1.5 cursor-pointer" onClick={runParse} disabled={loading || files.length === 0}>
                    {loading ? (
                      <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading Statement...</>
                    ) : (
                      <><Sparkles className="h-3.5 w-3.5" /> Parse Statement</>
                    )}
                  </Button>
                ) : (
                  <Button size="sm" className="h-7.5 text-xs gap-1 cursor-pointer" onClick={() => setStep(2)} disabled={files.length === 0}>
                    {t("bankImport.next", appLanguage)} <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                )
              )}
              {step === 2 && (
                <Button size="sm" className="h-7.5 text-xs gap-1.5 cursor-pointer" onClick={runParse} disabled={loading || !apiKey.trim()}>
                  {loading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading Statement...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" /> Parse Statement
                    </>
                  )}
                </Button>
              )}
              {step === 3 && !importDone && (
                <Button size="sm" className="h-7.5 text-xs gap-1.5 cursor-pointer" onClick={doImport} disabled={selectedCount === 0}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("bankImport.importBtn", appLanguage, { count: String(selectedCount) })}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
