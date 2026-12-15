import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Sparkles, X, Send, Bot, ChevronRight, Loader2,
  Wifi, WifiOff, ChevronDown, AlertTriangle, Star,
  GripVertical, Mic, MicOff, Volume2, VolumeX, BookOpen,
  AudioLines, Plus, Settings2, Activity, Paperclip,
  ImagePlus, ExternalLink, ArrowUpRight, Trash2, ShieldCheck,
  Zap, Check
} from "lucide-react";
import { useBudget, formatMoney, getBudgetState, budgetActions, type AiKey, type AiProvider } from "@/lib/budget-store";
import { generatePredictiveInsights } from "@/lib/predictive-analytics";
import { callAiChatStream, type ChatMessage } from "@/lib/ai-chat";
import { parseAndExecuteAiTools } from "@/lib/ai-tools";
import { buildSmartAiContext, generateOfflineSmartReply } from "@/lib/ai-context";
import { detectProvider, FALLBACK_MODELS, fetchAvailableModels, getModelBadge, getModelDisplayName } from "@/lib/ai-parser";
import { generateAmbientFinancialRadar, type RadarInsight } from "@/lib/financial-radar";
import { toast } from "sonner";
import { CLOUD_VOICE_OPTIONS, type CloudAiVoice } from "@/lib/ai-tts";
import { speakUnifiedText, stopAllSpeech } from "@/lib/tts-helper";
import { t, isRtlLanguage, resolveEffectiveLanguage } from "@/lib/i18n";
import { transcribeAudio } from "@/lib/ai-stt";

const IS_ELECTRON = !!window.electronAPI?.isElectron;
const IS_CAPACITOR =
  typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();

const SUGGESTED_QUESTIONS = [
  "How can I adjust my pace for the rest of the month?",
  "Can I afford a ₦50,000 purchase?",
  "Where did most of my money go this month?",
  "How much am I on track to save this month?",
  "What will my balance be in 3 months?",
];

const PROVIDER_COLORS: Record<string, string> = {
  openai: "bg-emerald-500",
  anthropic: "bg-orange-500",
  gemini: "bg-blue-500",
  grok: "bg-purple-500",
  groq: "bg-rose-500",
  ollama: "bg-cyan-500",
  webllm: "bg-indigo-500",
};

// ── Ambient Financial Radar Component ──────────────────────────────────────────
function AmbientRadarCard({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  const transactions = useBudget((s) => s.transactions);
  const monthlyIncomeBudget = useBudget((s) => s.monthlyIncomeBudget);
  const monthlyExpenseBudget = useBudget((s) => s.monthlyExpenseBudget);
  const plannedBills = useBudget((s) => s.plannedBills);
  const currency = useBudget((s) => s.currency);

  const radarInsights = useMemo(
    () => generateAmbientFinancialRadar(transactions, monthlyIncomeBudget, monthlyExpenseBudget, plannedBills, currency),
    [transactions, monthlyIncomeBudget, monthlyExpenseBudget, plannedBills, currency]
  );

  if (radarInsights.length === 0) return null;

  return (
    <div className="rounded-2xl border border-border/60 bg-gradient-to-br from-primary/10 via-background to-muted/20 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-primary" /> Ambient Financial Radar
        </span>
      </div>
      <div className="space-y-1.5">
        {radarInsights.map((insight) => (
          <div
            key={insight.id}
            className="flex flex-col gap-1 rounded-xl border border-border/40 bg-background/80 p-2 text-xs hover:border-primary/40 transition-colors"
          >
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <span>{insight.icon}</span>
              <span className="font-semibold">{insight.title}</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">{insight.message}</p>
            <button
              type="button"
              onClick={() => onSelectPrompt(insight.queryPrompt)}
              className="self-start mt-0.5 text-[10px] text-primary hover:underline flex items-center gap-0.5 font-semibold cursor-pointer"
            >
              <span>Ask Co-pilot</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Mode / key controls ───────────────────────────────────────────────────────
function AssistantControls({
  mode,
  onModeChange,
  aiKeys,
  selectedKeyId,
  onKeyChange,
  selectedModel,
  onModelChange,
  onOpenSettings,
}: {
  mode: "offline" | "online";
  onModeChange: (m: "offline" | "online") => void;
  aiKeys: AiKey[];
  selectedKeyId: string | null;
  onKeyChange: (id: string) => void;
  selectedModel: string;
  onModelChange: (m: string) => void;
  onOpenSettings?: () => void;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedKey = aiKeys.find((k) => k.id === selectedKeyId) ?? aiKeys[0] ?? null;
  const [liveFetchedModels, setLiveFetchedModels] = useState<string[]>([]);

  useEffect(() => {
    if (selectedKey?.key && selectedKey?.provider) {
      setLiveFetchedModels([]);
      fetchAvailableModels(selectedKey.key, selectedKey.provider).then((models: string[]) => {
        if (models && models.length > 0) {
          setLiveFetchedModels(models);
        }
      });
    }
  }, [selectedKey?.id, selectedKey?.key, selectedKey?.provider]);

  const availableModels = useMemo(() => {
    if (liveFetchedModels.length > 0) return liveFetchedModels;
    return selectedKey ? (FALLBACK_MODELS[selectedKey.provider] ?? []) : [];
  }, [liveFetchedModels, selectedKey]);

  const activeModel = selectedModel || selectedKey?.selectedModel || availableModels[0] || "";
  const isRuleBased = mode === "offline" || !selectedKey;
  const isLocalEngine =
    selectedKey?.provider === "ollama" || (selectedKey?.provider as string) === "webllm";

  // Click outside to close menu
  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showMenu]);

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/50 bg-muted/20 w-full text-xs">
      {/* Unified Model / Mode Selector Pill */}
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setShowMenu((v) => !v)}
          className="group flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border/70 bg-background/90 hover:bg-muted hover:border-border text-foreground transition-all cursor-pointer max-w-[210px] sm:max-w-[260px] shadow-2xs"
          title="Change AI model, engine, or mode"
        >
          {isRuleBased ? (
            <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : isLocalEngine ? (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          ) : (
            <div
              className={`h-2 w-2 rounded-full shrink-0 ${PROVIDER_COLORS[selectedKey?.provider ?? ""] ?? "bg-primary"}`}
            />
          )}

          <span className="truncate font-medium text-[11px] sm:text-xs">
            {isRuleBased
              ? "Rule-Based (Instant)"
              : (getModelDisplayName(activeModel) || activeModel || selectedKey?.label || "AI Model")}
          </span>

          <ChevronDown
            className={`w-3 h-3 text-muted-foreground group-hover:text-foreground shrink-0 transition-transform duration-150 ${showMenu ? "rotate-180" : ""}`}
          />
        </button>

        {/* Dropdown Popover */}
        {showMenu && (
          <div className="absolute top-full mt-1.5 left-0 z-50 w-72 sm:w-80 rounded-2xl border border-border/80 bg-popover/95 backdrop-blur-md shadow-2xl p-1.5 animate-in fade-in-0 zoom-in-95 text-foreground space-y-1">
            {/* If user has multiple keys/engines: Engine Selector tabs/chips */}
            {aiKeys.length > 1 && (
              <div className="px-2 pt-1 pb-1.5 border-b border-border/40">
                <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                  Engine / Provider
                </div>
                <div className="flex flex-wrap gap-1">
                  {aiKeys.map((k) => {
                    const isKeyActive = k.id === selectedKey?.id;
                    const isOfflineKey =
                      k.provider === "ollama" || (k.provider as string) === "webllm";
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => {
                          onKeyChange(k.id);
                          onModelChange(k.selectedModel ?? "");
                          onModeChange("online");
                        }}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                          isKeyActive
                            ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                            : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        {isOfflineKey ? (
                          <ShieldCheck
                            className={`w-3 h-3 ${isKeyActive ? "text-primary-foreground" : "text-emerald-500"}`}
                          />
                        ) : (
                          <div
                            className={`h-2 w-2 rounded-full ${isKeyActive ? "bg-primary-foreground" : (PROVIDER_COLORS[k.provider] ?? "bg-muted-foreground")}`}
                          />
                        )}
                        <span className="truncate max-w-[110px]">{k.label}</span>
                        {k.isDefault && <Star className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Model List for currently selected Key */}
            {availableModels.length > 0 && (
              <div className="py-1">
                <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 px-2 flex items-center justify-between">
                  <span>Available Models</span>
                  {isLocalEngine && (
                    <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-normal">
                      Offline / Local
                    </span>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5 overscroll-contain px-0.5">
                  {availableModels.map((m) => {
                    const isModelActive =
                      !isRuleBased &&
                      (activeModel === m || (!activeModel && m === availableModels[0]));
                    const badge = getModelBadge(m);
                    const displayName = getModelDisplayName(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          onModelChange(m);
                          onModeChange("online");
                          setShowMenu(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isModelActive
                            ? "bg-primary/10 text-primary font-semibold"
                            : "hover:bg-muted text-foreground"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-xs flex items-center gap-1.5">
                            {displayName}
                            {isModelActive && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono truncate">
                            {m}
                          </div>
                        </div>
                        {badge && (
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                              badge === "Recommended"
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                : badge === "Fast"
                                ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                                : badge === "Smart"
                                ? "bg-purple-500/15 text-purple-600 dark:text-purple-400"
                                : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Fast Rule-Based Fallback Option */}
            <div className="border-t border-border/40 pt-1">
              <button
                type="button"
                onClick={() => {
                  onModeChange("offline");
                  setShowMenu(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                  isRuleBased
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 font-semibold"
                    : "hover:bg-muted text-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1 rounded-lg bg-amber-500/15 text-amber-500 shrink-0">
                    <Zap className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-medium text-foreground text-xs">Rule-Based Assistant</div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      Fast heuristic replies • Zero download
                    </div>
                  </div>
                </div>
                {isRuleBased && <Check className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
              </button>
            </div>

            {/* Empty Keys Warning */}
            {aiKeys.length === 0 && (
              <div className="p-2.5 text-center space-y-1.5">
                <p className="text-[11px] text-muted-foreground">No AI model configured yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onOpenSettings?.();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Set Up Offline or Cloud AI
                </button>
              </div>
            )}

            {/* Settings Footer */}
            <div className="border-t border-border/40 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  onOpenSettings?.();
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5" /> Manage Models & Engines in Settings
                </span>
                <ArrowUpRight className="w-3 h-3 opacity-60" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Discreet Status / Engine Tag */}
      <div className="flex items-center gap-1.5 shrink-0">
        {isRuleBased ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-full border border-border/50">
            <Zap className="w-2.5 h-2.5 text-amber-500" />
            Instant
          </span>
        ) : isLocalEngine ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            100% Offline
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/20">
            Cloud AI
          </span>
        )}
      </div>
    </div>
  );
}

function DraggableTab({ onClick, isRtl }: { onClick: () => void; isRtl?: boolean }) {
  const [posY, setPosY] = useState(() => {
    try { return Number(localStorage.getItem("ai_tab_y") ?? window.innerHeight / 2); }
    catch { return 300; }
  });
  const dragging = useRef(false);
  const hasMoved = useRef(false);
  const startY = useRef(0);
  const startPosY = useRef(0);

  const onDragStart = (clientY: number) => {
    dragging.current = true;
    hasMoved.current = false;
    startY.current = clientY;
    startPosY.current = posY;
  };

  const onMouseDown = (e: React.MouseEvent) => {
    onDragStart(e.clientY);
    e.preventDefault();
  };

  const onTouchStart = (e: React.TouchEvent) => {
    onDragStart(e.touches[0].clientY);
  };

  const posYRef = useRef(posY);
  posYRef.current = posY;

  useEffect(() => {
    const onMove = (clientY: number) => {
      if (!dragging.current) return;
      if (Math.abs(clientY - startY.current) > 4) hasMoved.current = true;
      const newY = Math.max(60, Math.min(window.innerHeight - 80, startPosY.current + (clientY - startY.current)));
      posYRef.current = newY;
      setPosY(newY);
    };

    const onEnd = () => {
      if (dragging.current) {
        dragging.current = false;
        try { localStorage.setItem("ai_tab_y", String(posYRef.current)); } catch { }
      }
    };

    const onMouseMove = (e: MouseEvent) => onMove(e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (!dragging.current) return;
      onMove(e.touches[0].clientY);
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mouseup", onEnd, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onEnd);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, []);

  return (
    <button
      data-tour="ai-assistant"
      onMouseDown={onMouseDown}
      onTouchStart={onTouchStart}
      onClick={(e) => { if (hasMoved.current) { e.preventDefault(); hasMoved.current = false; } else onClick(); }}
      aria-label="Open AI Assistant"
      className={`fixed z-50 flex items-center justify-center w-11 h-11 md:w-9 md:h-9 bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-all active:scale-95 cursor-pointer select-none touch-none ${
        isRtl ? "left-0 rounded-r-xl" : "right-0 rounded-l-xl"
      }`}
      style={{ top: posY, transform: "translateY(-50%)" }}
    >
      <Sparkles className="w-5 h-5 md:w-4 md:h-4" />
    </button>
  );
}

interface ActionDestination {
  path: string;
  label: string;
}

function getActionDestination(actionText: string, appLanguage: string): ActionDestination {
  const lower = actionText.toLowerCase();

  if (lower.includes("bill") || lower.includes("budget target") || lower.includes("budget for") || lower.includes("budget targets")) {
    return {
      path: "/bills",
      label: t("widget.viewInBudgets", appLanguage),
    };
  }

  if (
    lower.includes("category") ||
    lower.includes("source") ||
    lower.includes("theme") ||
    lower.includes("currency") ||
    lower.includes("language") ||
    lower.includes("date display") ||
    lower.includes("vat rate") ||
    lower.includes("vat for")
  ) {
    return {
      path: "/settings",
      label: t("widget.viewInSettings", appLanguage),
    };
  }

  // Default: Transaction ledger
  return {
    path: "/transactions",
    label: t("widget.viewInLedger", appLanguage),
  };
}

function FormattedMessage({ 
  text, 
  appLanguage, 
  onNavigate 
}: { 
  text: string; 
  appLanguage: string; 
  onNavigate?: (path: string) => void;
}) {
  // Strip any raw [TOOL_CALL: ...] directives from display if present
  const cleanedText = (text || "").replace(/\[TOOL_CALL:[\s\S]*?\]/gi, "").trim();
  const lines = cleanedText.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((line, lineIdx) => {
        if (!line.trim()) return <div key={lineIdx} className="h-1" />;

        // Interactive Execution Card
        if (line.includes("✅ *Executed:") || line.startsWith("✅ *")) {
          const clean = line.replace(/^[✅\s*]+/, "").replace(/\*+$/, "").trim();
          const destination = getActionDestination(clean, appLanguage);
          return (
            <div
              key={lineIdx}
              className="my-2 flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300"
            >
              <div className="flex items-center gap-1.5 font-medium">
                <Sparkles className="h-4 w-4 text-emerald-500 shrink-0" />
                <span className="font-semibold">{clean}</span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(destination.path)}
                  className="self-start text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer mt-0.5"
                >
                  <span>{destination.label}</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        }

        // Search Results Header
        if (line.includes("🔍 **Search Results")) {
          return (
            <div
              key={lineIdx}
              className="mt-2 text-[11px] font-bold text-primary flex items-center gap-1"
            >
              {line.replace(/[*#]/g, "")}
            </div>
          );
        }

        const parts = line.split(/(\*\*.*?\*\*)/g);
        return (
          <p key={lineIdx} className="leading-relaxed">
            {parts.map((part, i) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={i} className="font-bold text-foreground">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return <span key={i}>{part}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

const CHAT_STORAGE_KEY = "pacific_ai_chat_history";

export function AIAssistantWidget() {
  const navigate = useNavigate();
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const isRtl = isRtlLanguage(appLanguage);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(CHAT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [mode, setMode] = useState<"offline" | "online">("offline");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Multimodal image attachment state
  const [attachedImage, setAttachedImage] = useState<{
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Voice recording & dictation state
  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  const aiAssistantEnabled = useBudget((s) => s.aiAssistantEnabled);
  const aiWritePermissionEnabled = useBudget((s) => s.aiWritePermissionEnabled);
  const aiPredictiveEnabled = useBudget((s) => s.aiPredictiveEnabled);
  const aiKeys = useBudget((s) => s.aiKeys) ?? [];
  const voiceEnabled = useBudget((s: any) => s.aiVoiceOutputEnabled ?? true);
  const setVoiceEnabled = (v: boolean) => budgetActions.setAiVoiceOutputEnabled(v);
  const aiVoiceEngine = useBudget((s) => s.aiVoiceEngine ?? "cloud-ai");
  const aiCloudVoice = useBudget((s) => s.aiCloudVoice ?? "nova");
  const aiVoicePreference = useBudget((s) => s.aiVoicePreference ?? "sweet-female");
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);

  // Close voice menu when clicking outside
  const voiceMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (voiceMenuRef.current && !voiceMenuRef.current.contains(e.target as Node)) {
        setShowVoiceMenu(false);
      }
    };
    if (showVoiceMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showVoiceMenu]);

  const toggleVoiceOutput = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (next) {
      toast.success(aiVoiceEngine === "cloud-ai" ? "Studio AI Voice Enabled" : "Device Voice Enabled");
      primeSpeechEngine(true);
      speakText(aiVoiceEngine === "cloud-ai" ? "Studio AI voice enabled." : "Device voice enabled.", true);
    } else {
      stopAllSpeech();
      toast.info("AI Voice Muted");
    }
  };

  const defaultKey = aiKeys.find((k) => k.isDefault) ?? aiKeys[0] ?? null;
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(defaultKey?.id ?? null);
  const [selectedModel, setSelectedModel] = useState<string>(defaultKey?.selectedModel ?? "");
  const selectedKey = aiKeys.find((k) => k.id === selectedKeyId) ?? defaultKey;

  // Persist chat messages to localStorage only when not actively streaming
  useEffect(() => {
    if (loading) return;
    try {
      if (messages.length > 0) {
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
      } else {
        localStorage.removeItem(CHAT_STORAGE_KEY);
      }
    } catch (err) {
      console.warn("Failed to persist AI chat history:", err);
    }
  }, [messages, loading]);

  // Global keyboard shortcut to toggle AI Assistant (Ctrl+J, Cmd+J, Ctrl+/)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isTargetInput = (e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA";
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "j" || e.key === "/")) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open && !isTargetInput) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  useEffect(() => { if (!selectedKeyId && aiKeys.length > 0) setSelectedKeyId(aiKeys[0].id); }, [aiKeys]);
  useEffect(() => { if (aiKeys.length > 0 && aiAssistantEnabled) setMode("online"); else setMode("offline"); }, [aiKeys.length, aiAssistantEnabled]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const keyboardH = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardOffset(keyboardH);
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  if (!aiAssistantEnabled && !aiPredictiveEnabled) return null;

  const speakText = useCallback(async (text: string, overrideVoiceEnabled?: boolean) => {
    const enabled = overrideVoiceEnabled ?? voiceEnabled;
    if (!enabled) return;

    try {
      const cleanText = text
        .replace(/```[\s\S]*?```/g, "code block")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*#`_\-~]/g, "")
        .trim();

      if (!cleanText) return;
      const pref = getBudgetState().aiVoicePreference || "sweet-female";
      await speakUnifiedText(cleanText, pref);
    } catch (err) {
      console.warn("TTS engine error:", err);
    }
  }, [voiceEnabled]);

  const send = useCallback(async (userText: string, imageToAttach?: typeof attachedImage) => {
    const textToSend = userText.trim();
    const activeImage = imageToAttach ?? attachedImage;
    if ((!textToSend && !activeImage) || loading) return;

    const userMsg: ChatMessage = {
      role: "user",
      content: textToSend || "Extract and log this receipt.",
      image: activeImage ? { mimeType: activeImage.mimeType, base64: activeImage.base64 } : undefined,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setAttachedImage(null);
    setLoading(true);
    setError(null);

    if (mode === "offline" || !selectedKey) {
      setTimeout(() => { 
        const reply = generateOfflineSmartReply(textToSend);
        setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
        setLoading(false);
        speakText(reply);
      }, 300);
      return;
    }
    
    let rafHandle: number | null = null;

    try {
      const smartSnapshot = buildSmartAiContext(textToSend);
      const provider = (selectedKey.provider as AiProvider) || detectProvider(selectedKey.key);
      const model = selectedModel || selectedKey.selectedModel;

      // Add empty assistant placeholder to stream tokens into
      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

      // Smooth 35ms RAF throttle to eliminate React DOM thrashing during high-speed SSE streaming
      let lastRender = 0;
      let pendingAccumulated = "";

      const onChunkThrottled = (_chunk: string, accumulated: string) => {
        pendingAccumulated = accumulated;
        const now = performance.now();
        if (now - lastRender > 35) {
          lastRender = now;
          setMessages((prev) => {
            const updated = [...prev];
            if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
              updated[updated.length - 1] = { role: "assistant", content: pendingAccumulated };
            }
            return updated;
          });
        } else if (!rafHandle) {
          rafHandle = requestAnimationFrame(() => {
            rafHandle = null;
            lastRender = performance.now();
            setMessages((prev) => {
              const updated = [...prev];
              if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
                updated[updated.length - 1] = { role: "assistant", content: pendingAccumulated };
              }
              return updated;
            });
          });
        }
      };

      const rawReply = await callAiChatStream(
        [...messages, userMsg],
        selectedKey.key,
        provider,
        model || undefined,
        aiWritePermissionEnabled,
        onChunkThrottled,
        undefined,
        smartSnapshot
      );

      if (rafHandle) {
        cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }

      const toolResult = aiWritePermissionEnabled
        ? parseAndExecuteAiTools(rawReply)
        : { executed: false, cleanText: rawReply.replace(/\[TOOL_CALL:[\s\S]*?\]/gi, "").trim(), searchResults: undefined };

      let finalText = toolResult.cleanText;

      // Multi-turn agentic loop: If the model invoked historical search, feed DB results back for natural conversational synthesis
      if (toolResult.searchResults && toolResult.searchResults.length > 0) {
        const sr = toolResult.searchResults[0];
        const searchSummaryLines = sr.matches.slice(0, 10).map((t) =>
          `• ${t.date} [${t.type.toUpperCase()}] ${t.name}: ${getBudgetState().currency}${t.amount.toLocaleString()} (${t.category})${t.notes ? ` - ${t.notes}` : ""}`
        );
        const searchPrompt = `[SYSTEM TOOL RESULT: search_transactions]
Query: "${sr.query}"
Total Matches Found in Database: ${sr.matchCount}
Total Sum of Matches: ${getBudgetState().currency}${sr.totalAmount.toLocaleString()}
Top Records:
${searchSummaryLines.join("\n") || "None"}
[END TOOL RESULT]
Please synthesize these search results into a concise, natural response answering the user's question directly.`;

        try {
          const synthesizedReply = await callAiChatStream(
            [
              ...messages,
              userMsg,
              { role: "assistant", content: rawReply },
              { role: "user", content: searchPrompt },
            ],
            selectedKey.key,
            provider,
            model || undefined,
            false, // read-only on synthesis turn
            onChunkThrottled,
            undefined,
            smartSnapshot
          );
          if (rafHandle) {
            cancelAnimationFrame(rafHandle);
            rafHandle = null;
          }
          finalText = synthesizedReply.trim();
        } catch (synthErr) {
          console.warn("Agentic tool synthesis failed, falling back to clean text:", synthErr);
        }
      }

      setMessages((prev) => {
        const updated = [...prev];
        if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
          updated[updated.length - 1] = { role: "assistant", content: finalText };
        }
        return updated;
      });

      setLoading(false);
      await speakText(finalText);
    } catch (e: any) {
      if (rafHandle) {
        cancelAnimationFrame(rafHandle);
      }
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setLoading(false);
      setMessages((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].role === "assistant" && !prev[prev.length - 1].content) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    }
  }, [loading, messages, mode, selectedKey, selectedModel, speakText, aiWritePermissionEnabled, attachedImage]);

  const handleImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload a valid image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setAttachedImage({
        mimeType: file.type,
        base64: dataUrl,
        previewUrl: dataUrl,
      });
      toast.info("Receipt image attached. Ask Co-pilot to extract or log it.");
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 150); }, [open]);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading, isTranscribing]);

  // Handle voice input: SpeechRecognition (browser) or MediaRecorder + Whisper (Desktop / Electron)
  const toggleListening = async () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    // Use Web Speech API if supported and not running in Electron
    if (SpeechRecognition && !IS_ELECTRON) {
      if (isListening) {
        setIsListening(false);
        try { recognitionRef.current?.stop?.(); } catch { }
        return;
      }

      try {
        if (!recognitionRef.current) {
          const recognition = new SpeechRecognition();
          recognition.continuous = false;
          recognition.interimResults = true;
          recognition.onresult = (e: any) => {
            const transcript = Array.from(e.results).map((r: any) => r[0]?.transcript || "").join("");
            if (transcript.trim()) setInput(transcript);
          };
          recognition.onend = () => setIsListening(false);
          recognition.onerror = (e: any) => {
            setIsListening(false);
            if (e.error === "not-allowed") toast.error("Microphone permission denied.");
          };
          recognitionRef.current = recognition;
        }

        setIsListening(true);
        recognitionRef.current.lang = resolveEffectiveLanguage(getBudgetState().appLanguage);
        recognitionRef.current.start();
      } catch (err: any) {
        console.warn("Could not start speech recognition:", err);
        setIsListening(false);
        toast.info("Could not start microphone. Please check permissions or type your question.");
      }
      return;
    }

    // Fallback for Desktop (Electron) and browsers without Web Speech: MediaRecorder + Whisper API
    if (isRecordingAudio) {
      // Stop recording and process transcription
      setIsRecordingAudio(false);
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch (err) {
        console.warn("Error stopping media recorder:", err);
      }
      return;
    }

    // Check for Whisper-capable key (OpenAI or Groq)
    const whisperKey = aiKeys.find((k) => k.provider === "openai" || k.provider === "groq") || 
      (selectedKey && (selectedKey.provider === "openai" || selectedKey.provider === "groq") ? selectedKey : null);

    if (!whisperKey) {
      toast.info("Voice dictation on Desktop uses Whisper AI. Please add an OpenAI or Groq key in Settings → AI.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        // Stop all audio tracks
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }

        const audioBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (audioBlob.size < 1000) {
          toast.info("No speech detected.");
          return;
        }

        setIsTranscribing(true);
        try {
          const transcribedText = await transcribeAudio(audioBlob, whisperKey.key, whisperKey.provider);
          if (transcribedText?.trim()) {
            setInput(transcribedText.trim());
            toast.success("Voice transcribed successfully!");
          }
        } catch (sttErr: any) {
          console.error("Whisper transcription failed:", sttErr);
          toast.error(`Transcription failed: ${sttErr.message || "Unknown error"}`);
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecordingAudio(true);
      toast.info("🎙️ Listening... Click mic again to finish.");
    } catch (micErr: any) {
      console.warn("Could not access microphone:", micErr);
      setIsRecordingAudio(false);
      toast.error("Microphone access denied or unavailable.");
    }
  };

  const primeSpeechEngine = (overrideEnabled?: boolean) => {
    const enabled = overrideEnabled ?? voiceEnabled;
    if (!enabled || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.resume();
      const dummy = new SpeechSynthesisUtterance("");
      dummy.volume = 0;
      window.speechSynthesis.speak(dummy);
    } catch (err) {
      console.warn("Failed to prime speech synthesis:", err);
    }
  };

  const modeIndicator = mode === "online"
    ? `${t("status.online", appLanguage)} · ${selectedKey?.provider ?? "AI"}`
    : `${t("status.offline", appLanguage)} · ${t("bankImport.local", appLanguage)}`;

  const isRecordingActive = isListening || isRecordingAudio;

  const panel = (
    <div className={`flex flex-col bg-card border border-border shadow-2xl overflow-hidden transition-all duration-300
      /* Mobile: full screen */
      fixed inset-x-0 bottom-0 top-0 h-[100dvh] z-40
      /* Desktop: side panel */
      md:inset-auto md:h-auto md:fixed ${isRtl ? "md:left-0 md:border-r md:border-l-0" : "md:right-0 md:border-l md:border-r-0"} md:w-[390px] md:z-40 md:border-y-0
      ${IS_ELECTRON ? "md:top-10 md:bottom-7" : "md:top-0 md:bottom-0"}
      ${open ? "translate-y-0 md:translate-x-0 opacity-100" : `translate-y-full md:translate-y-0 ${isRtl ? "md:-translate-x-full" : "md:translate-x-full"} opacity-0 pointer-events-none`}`}>

      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 md:pt-3 border-b border-border shrink-0 bg-gradient-to-r from-primary/10 via-transparent to-transparent">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/20">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-foreground flex items-center gap-1.5">
            {t("widget.aiTitle", appLanguage)}
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground hidden md:inline-block">Ctrl+J</span>
          </p>
          <div className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${mode === "online" ? "bg-emerald-400" : "bg-amber-400"}`} />
            <p className="text-[11px] text-muted-foreground">{modeIndicator}</p>
          </div>
        </div>
        {/* Voice Engine & Persona Menu */}
        <div className="relative ml-auto" ref={voiceMenuRef}>
          <button
            type="button"
            onClick={() => setShowVoiceMenu((prev) => !prev)}
            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-xs transition-colors cursor-pointer border ${
              voiceEnabled
                ? "bg-primary/15 text-primary border-primary/40 font-medium"
                : "bg-muted/40 text-muted-foreground border-transparent hover:bg-muted"
            }`}
            title="Voice Settings"
          >
            {voiceEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-primary" />
                <span className="text-[10px] font-bold">
                  {aiVoiceEngine === "cloud-ai" ? "AI Voice" : "Device"}
                </span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                <span className="text-[10px]">Muted</span>
              </>
            )}
          </button>

          {showVoiceMenu && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-border bg-popover/95 backdrop-blur-md p-3 shadow-2xl z-50 space-y-3">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Volume2 className="h-4 w-4 text-primary" /> Voice Output
                </span>
                <button
                  type="button"
                  onClick={toggleVoiceOutput}
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold transition-all ${
                    voiceEnabled
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {voiceEnabled ? "ON" : "OFF"}
                </button>
              </div>

              {/* Engine Switcher */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                  Voice Engine
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted/50 border border-border/60">
                  <button
                    type="button"
                    onClick={() => {
                      budgetActions.setAiVoiceEngine("cloud-ai");
                      if (!voiceEnabled) setVoiceEnabled(true);
                      const hasOpenAiKey = !!aiKeys.find((k) => k.provider === "openai")?.key;
                      if (!hasOpenAiKey) {
                        toast.info("💡 Add an OpenAI key in Settings → AI to hear the official ChatGPT human voice. Currently falling back to device voice.");
                      } else {
                        toast.success("Switched to Studio AI Voice (ChatGPT HD)");
                      }
                      speakText("Studio AI voice activated.", true);
                    }}
                    className={`flex flex-col items-center justify-center p-2 rounded-lg text-xs transition-all cursor-pointer ${
                      aiVoiceEngine === "cloud-ai"
                        ? "bg-primary text-primary-foreground font-bold shadow-sm"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="text-[11px]">🎙️ Studio AI</span>
                    <span className="text-[9px] opacity-80 font-normal">HD Realistic</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      budgetActions.setAiVoiceEngine("device");
                      if (!voiceEnabled) setVoiceEnabled(true);
                      toast.success("Switched to Local Device Voice");
                      speakText("Device voice activated.", true);
                    }}
                    className={`flex flex-col items-center justify-center p-2 rounded-lg text-xs transition-all cursor-pointer ${
                      aiVoiceEngine === "device"
                        ? "bg-primary text-primary-foreground font-bold shadow-sm"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="text-[11px]">📱 Device</span>
                    <span className="text-[9px] opacity-80 font-normal">Free / Offline</span>
                  </button>
                </div>
              </div>

              {/* Persona selection for Cloud AI */}
              {aiVoiceEngine === "cloud-ai" && (
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                    AI Voice Persona
                  </label>
                  <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto pr-1">
                    {CLOUD_VOICE_OPTIONS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          budgetActions.setAiCloudVoice(v.id);
                          if (!voiceEnabled) setVoiceEnabled(true);
                          speakText(`Hi! I am ${v.name.split(" ")[0]}, your Pacific Budget advisor.`, true);
                        }}
                        className={`flex flex-col text-left p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          aiCloudVoice === v.id
                            ? "border-primary bg-primary/10 text-primary font-bold"
                            : "border-border/50 hover:bg-muted/60 text-foreground"
                        }`}
                      >
                        <span className="text-[11px] capitalize">{v.name.split(" ")[0]}</span>
                        <span className="text-[9px] text-muted-foreground truncate">{v.gender}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Persona selection for Device */}
              {aiVoiceEngine === "device" && (
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                    Device Voice Style
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { id: "sweet-female", label: "Sweet Female" },
                      { id: "uk-female", label: "UK Female" },
                      { id: "natural-male", label: "Natural Male" },
                      { id: "system-default", label: "System Default" },
                    ].map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          budgetActions.setAiVoicePreference(d.id);
                          if (!voiceEnabled) setVoiceEnabled(true);
                          speakText("Testing device voice style.", true);
                        }}
                        className={`text-left p-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                          aiVoicePreference === d.id
                            ? "border-primary bg-primary/10 text-primary font-bold"
                            : "border-border/50 hover:bg-muted/60 text-foreground"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setMessages([]);
            localStorage.removeItem(CHAT_STORAGE_KEY);
            toast.info("Chat history cleared.");
          }}
          className="rounded-full p-2 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          title="Clear chat history"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <button onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-muted text-muted-foreground transition-colors cursor-pointer">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Controls */}
      <AssistantControls
        mode={mode} onModeChange={setMode}
        aiKeys={aiKeys} selectedKeyId={selectedKeyId}
        onKeyChange={(id) => { setSelectedKeyId(id); const k = aiKeys.find((ak) => ak.id === id); setSelectedModel(k?.selectedModel ?? ""); }}
        selectedModel={selectedModel} onModelChange={setSelectedModel}
        onOpenSettings={() => {
          setOpen(false);
          navigate({ to: "/settings", search: { tab: "ai" } as any });
        }}
      />

      {/* Chat Messages & Radar Feed */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
        {/* Proactive Ambient Radar Banner */}
        <AmbientRadarCard onSelectPrompt={(p) => send(p)} />

        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center text-muted-foreground space-y-3 mt-4">
            <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">{t("widget.welcomeTitle", appLanguage)}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{t("widget.welcomeSub", appLanguage)}</p>
            </div>

            <div className="w-full max-w-xs rounded-2xl border border-primary/30 bg-primary/5 p-3.5 space-y-2 text-left mt-2">
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <BookOpen className="h-4 w-4" /> {t("widget.newToAi", appLanguage)}
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {t("widget.needHelp", appLanguage)}
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate({ to: "/ai-tutorial" });
                }}
                className="w-full py-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-all shadow-sm cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" /> {t("widget.readGuide", appLanguage)}
              </button>
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
            {m.role === "assistant" && (
              <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="h-3.5 w-3.5 text-primary" />
              </div>
            )}
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-muted/60 text-foreground border border-border/40 rounded-tl-sm"}`}>
              {m.image && (
                <div className="mb-2 rounded-lg overflow-hidden border border-border/40 max-w-[200px]">
                  <img src={m.image.base64} alt="Attached receipt" className="w-full h-auto object-cover max-h-36" />
                </div>
              )}
              <FormattedMessage
                text={m.content}
                appLanguage={appLanguage}
                onNavigate={(path) => {
                  setOpen(false);
                  navigate({ to: path as any });
                }}
              />
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-2">
            <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
              <Loader2 className="h-3.5 w-3.5 text-primary animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm bg-muted/60 border border-border/40 px-4 py-3 flex gap-1 items-center">
              <span className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        )}

        {isTranscribing && (
          <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-primary">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>Transcribing audio with Whisper AI...</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500 flex gap-2 max-w-full overflow-hidden">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span className="min-w-0 flex-1 break-words whitespace-pre-wrap overflow-hidden">{error}</span>
          </div>
        )}

        {messages.length > 0 && !loading && (
          <div className="text-center pt-2">
            <button onClick={() => { setMessages([]); setError(null); }} className="text-[11px] text-muted-foreground hover:text-foreground transition-colors">
              {t("widget.clearChat", appLanguage)}
            </button>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Box with Multimodal Attachment */}
      <div
        className="shrink-0 px-4 py-3 bg-card pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-border/40 space-y-2"
        style={{ paddingBottom: keyboardOffset > 0 ? `${keyboardOffset + 16}px` : undefined }}
      >
        {/* Image Attachment Preview */}
        {attachedImage && (
          <div className="relative inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 p-1.5 pr-3 text-xs">
            <img src={attachedImage.previewUrl} alt="Receipt preview" className="h-10 w-10 rounded-lg object-cover" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[150px]">Receipt image attached</p>
              <p className="text-[10px] text-muted-foreground">Ready for AI analysis</p>
            </div>
            <button
              type="button"
              onClick={() => setAttachedImage(null)}
              className="ml-auto rounded-full p-1 text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 rounded-[28px] border border-border bg-muted/60 dark:bg-[#1f1f1f] px-3 py-1.5 focus-within:ring-1 focus-within:ring-primary/20 focus-within:border-primary/30 transition-all shadow-sm">
          {/* File attachment input */}
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImageFile(file);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach receipt image"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-foreground/10 transition-colors cursor-pointer"
          >
            <Paperclip className="h-4 w-4" />
          </button>

          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => {
              setTimeout(() => {
                inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 300);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                primeSpeechEngine();
                send(input);
              }
            }}
            placeholder={
              isRecordingActive
                ? "Listening... click mic to finish"
                : attachedImage
                ? "Ask Co-pilot to extract this receipt..."
                : mode === "offline"
                ? t("widget.placeholderOffline", appLanguage)
                : t("widget.placeholderOnline", appLanguage)
            }
            disabled={loading || isTranscribing}
            className="flex-1 bg-transparent text-[14px] text-foreground placeholder:text-muted-foreground/70 outline-none disabled:opacity-50 min-w-0"
          />

          <div className="flex items-center gap-1 shrink-0">
            {/* Dictation Mic Button */}
            <button
              type="button"
              onClick={toggleListening}
              disabled={loading || isTranscribing}
              title={isRecordingActive ? "Stop listening" : "Voice dictation"}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-all cursor-pointer ${
                isRecordingActive
                  ? "bg-red-500 text-white animate-pulse shadow-sm ring-4 ring-red-500/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-foreground/10"
              }`}
            >
              <Mic className="h-[18px] w-[18px]" />
            </button>

            {/* Send Button */}
            <button
              onClick={() => {
                primeSpeechEngine();
                send(input);
              }}
              disabled={loading || (!input.trim() && !attachedImage) || isTranscribing}
              title="Send message"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-all cursor-pointer ${
                input.trim() || attachedImage
                  ? "bg-primary text-primary-foreground hover:opacity-90 active:scale-95 shadow-sm"
                  : "bg-transparent text-muted-foreground opacity-40 cursor-not-allowed"
              }`}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 ml-0.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Draggable side tab (shows on both desktop and mobile) */}
      {!open && <DraggableTab onClick={() => setOpen(true)} isRtl={isRtl} />}

      {/* Panel */}
      {panel}

      {/* Mobile backdrop */}
      {open && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}

      <style>{`
        @keyframes ai-pulse {
          0%, 100% { box-shadow: 0 0 0 0 hsla(var(--primary) / 0.4); }
          50% { box-shadow: 0 0 0 12px hsla(var(--primary) / 0); }
        }
      `}</style>
    </>
  );
}

