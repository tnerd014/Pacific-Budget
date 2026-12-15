/**
 * VoiceTransactionWidget.tsx
 * Minimalist, theme-native voice transaction capture widget.
 *
 * Automatically detects when speech finishes (silence debounce / speech-end)
 * and parses immediately using the active AI Model & Provider configured in Settings.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { Mic, Loader2, X, CheckCircle2, RotateCcw, Sparkles } from "lucide-react";
import { useBudget, getBudgetState } from "@/lib/budget-store";
import { parseVoiceTranscript } from "@/lib/ai-voice";
import { transcribeAudio } from "@/lib/ai-stt";
import { getModelDisplayName } from "@/lib/ai-parser";
import type { ParsedShareTransaction } from "@/lib/share-intent";
import { resolveEffectiveLanguage } from "@/lib/i18n";
import { haptics } from "@/lib/haptics";

const IS_CAPACITOR =
  typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();

type WidgetState = "listening" | "processing" | "done" | "error";

interface Props {
  onParsed: (result: ParsedShareTransaction) => void;
  onClose: () => void;
}

export function VoiceTransactionWidget({ onParsed, onClose }: Props) {
  const incomeCategories = useBudget((s) => s.incomeCategories || []);
  const expenseCategories = useBudget((s) => s.expenseCategories || []);
  const aiKeys = useBudget((s) => s.aiKeys || []);
  const aiApiKey = useBudget((s) => s.aiApiKey || "");
  const aiConfig = useBudget((s) => s.aiConfig);
  const aiProvider = useBudget((s) => s.aiProvider);

  // Active key & configured model from Settings
  const defaultKey = (aiKeys || []).find((k) => k.isDefault) || aiKeys?.[0] || null;
  const activeKey = defaultKey?.key ? defaultKey : null;

  const resolvedApiKey = (activeKey?.key || aiConfig?.apiKey || aiApiKey || "").trim();
  const resolvedProvider = activeKey?.provider || aiConfig?.provider || aiProvider || "unknown";
  const resolvedModel = activeKey?.selectedModel || undefined;

  const resolvedModelName = resolvedModel
    ? getModelDisplayName(resolvedModel) || resolvedModel
    : resolvedProvider && resolvedProvider !== "unknown"
    ? `${String(resolvedProvider).toUpperCase()} AI`
    : null;

  const [state, setState] = useState<WidgetState>("listening");
  const [transcript, setTranscript] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isMountedRef = useRef(true);
  const isProcessingRef = useRef(false);
  const isDeliberateStopRef = useRef(false);
  const transcriptRef = useRef("");
  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Stable refs for props & stores to avoid useEffect re-triggering
  const onParsedRef = useRef(onParsed);
  onParsedRef.current = onParsed;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const incomeCategoriesRef = useRef(incomeCategories);
  incomeCategoriesRef.current = incomeCategories;
  const expenseCategoriesRef = useRef(expenseCategories);
  expenseCategoriesRef.current = expenseCategories;

  const resolvedApiKeyRef = useRef(resolvedApiKey);
  resolvedApiKeyRef.current = resolvedApiKey;
  const resolvedProviderRef = useRef(resolvedProvider);
  resolvedProviderRef.current = resolvedProvider;
  const resolvedModelRef = useRef(resolvedModel);
  resolvedModelRef.current = resolvedModel;

  const whisperKey =
    (aiKeys || []).find((k) => k.provider === "groq" || k.provider === "openai") ||
    (resolvedProvider === "groq" || resolvedProvider === "openai"
      ? { key: resolvedApiKey, provider: resolvedProvider as any }
      : null);
  const whisperKeyRef = useRef(whisperKey);
  whisperKeyRef.current = whisperKey;

  // Fallback audio recorder for environments without Web Speech
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // ── Stop Listening Helper ──────────────────────────────────────────────────
  const stopListening = useCallback(() => {
    isDeliberateStopRef.current = true;
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        if (typeof recognitionRef.current.stop === "function") {
          recognitionRef.current.stop();
        }
      } catch {}
      recognitionRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      mediaRecorderRef.current = null;
    }
  }, []);

  // ── Parse Spoken Text ───────────────────────────────────────────────────────
  const processText = useCallback(async (rawSpokenText: string) => {
    if (!isMountedRef.current) return;
    const textToParse = rawSpokenText.trim();
    if (!textToParse) {
      setState("error");
      setErrorMsg("Didn't catch any words. Tap mic to try again.");
      haptics.notification("warning");
      return;
    }

    setState("processing");
    stopListening();
    haptics.impact("light");

    try {
      const parsed = await parseVoiceTranscript(
        textToParse,
        resolvedApiKeyRef.current || undefined,
        incomeCategoriesRef.current,
        expenseCategoriesRef.current,
        resolvedModelRef.current,
        resolvedProviderRef.current
      );
      if (!isMountedRef.current) return;

      setState("done");
      haptics.notification("success");
      setTimeout(() => {
        if (isMountedRef.current) onParsedRef.current(parsed);
      }, 400);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      setState("error");
      setErrorMsg(err?.message || "Could not parse transaction. Tap to try again.");
      haptics.notification("warning");
    }
  }, [stopListening]);

  // ── Trigger Auto-Parse (End of Speech Detected) ────────────────────────────
  const triggerAutoParse = useCallback(
    (text: string) => {
      if (isProcessingRef.current) return;
      const clean = text.trim();
      if (!clean) return;
      isProcessingRef.current = true;
      stopListening();
      processText(clean);
    },
    [stopListening, processText]
  );

  // ── Start Listening Session ────────────────────────────────────────────────
  const startSession = useCallback(async () => {
    stopListening();
    isDeliberateStopRef.current = false;
    isProcessingRef.current = false;
    setState("listening");
    setTranscript("");
    transcriptRef.current = "";
    setErrorMsg("");
    haptics.impact("medium");

    const lang = resolveEffectiveLanguage(getBudgetState().appLanguage);

    // 1. Native Capacitor Speech Recognition (Android)
    if (IS_CAPACITOR) {
      try {
        const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
        const avail = await SpeechRecognition.available().catch(() => ({ available: false }));
        if (avail?.available) {
          const perms = await SpeechRecognition.checkPermissions().catch(() => null);
          if (perms?.speechRecognition !== "granted") {
            await SpeechRecognition.requestPermissions().catch(() => {});
          }
          await SpeechRecognition.removeAllListeners().catch(() => {});

          await SpeechRecognition.addListener("partialResults", (data: { matches: string[] }) => {
            if (isProcessingRef.current) return;
            const word = data?.matches?.[0] || "";
            if (word.trim()) {
              transcriptRef.current = word.trim();
              setTranscript(word.trim());

              if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
              // Auto-detect silence: 1100ms after last spoken word
              silenceTimerRef.current = setTimeout(() => {
                triggerAutoParse(transcriptRef.current);
              }, 1100);
            }
          });

          await SpeechRecognition.start({
            language: lang,
            maxResults: 1,
            partialResults: true,
            popup: false,
          });
          recognitionRef.current = SpeechRecognition;
          return;
        }
      } catch (err) {
        console.warn("Capacitor SpeechRecognition fallback:", err);
      }
    }

    // 2. Web Speech API (Browser / Chrome / Edge / WebView)
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR) {
      try {
        const recognition = new SR();
        recognitionRef.current = recognition;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = lang;

        recognition.onresult = (e: SpeechRecognitionEvent) => {
          if (isProcessingRef.current) return;
          let full = "";
          let isFinalDetected = false;
          for (let i = 0; i < e.results.length; i++) {
            full += e.results[i][0].transcript;
            if (e.results[i].isFinal) isFinalDetected = true;
          }

          const trimmed = full.trim();
          if (trimmed) {
            transcriptRef.current = trimmed;
            setTranscript(trimmed);

            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);

            // Auto-detect completion: 400ms if final result flag set, else 1100ms of silence
            silenceTimerRef.current = setTimeout(
              () => {
                triggerAutoParse(transcriptRef.current);
              },
              isFinalDetected ? 400 : 1100
            );
          }
        };

        recognition.onspeechend = () => {
          // Native speech recognizer detected pause in vocalization
          if (isProcessingRef.current) return;
          if (transcriptRef.current.trim()) {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = setTimeout(() => {
              triggerAutoParse(transcriptRef.current);
            }, 400);
          }
        };

        recognition.onend = () => {
          if (!isMountedRef.current || isProcessingRef.current || isDeliberateStopRef.current) return;

          // If speech was recorded before onend fired, parse it immediately
          if (transcriptRef.current.trim()) {
            triggerAutoParse(transcriptRef.current);
            return;
          }

          // In browsers like Chrome, recognition can silently timeout after brief silence.
          // Gracefully restart to keep listening without showing an error screen.
          try {
            recognition.start();
          } catch {
            if (!isDeliberateStopRef.current && !isProcessingRef.current && isMountedRef.current) {
              setState("error");
              setErrorMsg("Tap to speak again.");
            }
          }
        };

        recognition.onerror = (e: SpeechRecognitionErrorEvent) => {
          if (isProcessingRef.current || isDeliberateStopRef.current) return;

          if (e.error === "no-speech" || e.error === "aborted") {
            return;
          }

          if (e.error === "not-allowed") {
            setState("error");
            setErrorMsg("Microphone access was denied. Please allow mic permissions.");
            haptics.notification("warning");
            return;
          }

          if (e.error === "audio-capture") {
            setState("error");
            setErrorMsg("No microphone was detected on this device.");
            haptics.notification("warning");
            return;
          }

          if (transcriptRef.current.trim()) {
            triggerAutoParse(transcriptRef.current);
          }
        };

        recognition.start();
        return;
      } catch (err) {
        console.warn("Web SpeechRecognition failed to start:", err);
      }
    }

    // 3. MediaRecorder + Whisper Fallback (for browsers lacking Web Speech)
    if (whisperKeyRef.current?.key && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        recordedChunksRef.current = [];

        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
        };

        recorder.onstop = async () => {
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((track) => track.stop());
            mediaStreamRef.current = null;
          }
          if (recordedChunksRef.current.length > 0 && isMountedRef.current && !isDeliberateStopRef.current) {
            setState("processing");
            try {
              const audioBlob = new Blob(recordedChunksRef.current, { type: "audio/webm" });
              const transcribed = await transcribeAudio(
                audioBlob,
                whisperKeyRef.current!.key,
                whisperKeyRef.current!.provider
              );
              if (transcribed.trim()) {
                setTranscript(transcribed.trim());
                processText(transcribed.trim());
                return;
              }
            } catch (wErr: any) {
              console.warn("Whisper transcription error:", wErr);
            }
          }
          if (isMountedRef.current && !isProcessingRef.current && !isDeliberateStopRef.current) {
            setState("error");
            setErrorMsg("Could not transcribe audio. Tap to retry.");
          }
        };

        recorder.start(250);

        // Auto-stop recording after 5 seconds of capture
        silenceTimerRef.current = setTimeout(() => {
          if (recorder.state === "recording") {
            recorder.stop();
          }
        }, 5000);
        return;
      } catch (err) {
        console.warn("MediaRecorder fallback failed:", err);
      }
    }

    // If no recognition engine could be started
    setState("error");
    setErrorMsg("Voice recognition is not supported or microphone is disabled.");
  }, [stopListening, triggerAutoParse, processText]);

  // ── Keyboard Esc listener & Initial Mount (Runs Once on Mount) ─────────────
  useEffect(() => {
    isMountedRef.current = true;
    startSession();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      isMountedRef.current = false;
      stopListening();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []); // Run strictly once on mount to prevent unmount-stop loops

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
      />

      {/* Centered Minimalist Theme-Native Modal */}
      <div
        className="vw-card fixed z-50 left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+28px)] sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 w-[min(340px,calc(100vw-32px))] bg-card text-card-foreground border border-border/80 rounded-3xl p-6 shadow-2xl flex flex-col items-center select-none animate-in fade-in zoom-in-95 duration-200"
        style={{
          boxShadow: "0 20px 50px -10px rgba(0,0,0,0.5), 0 0 0 1px var(--color-border)",
        }}
      >
        {/* Subtle Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
          title="Close"
        >
          <X size={16} />
        </button>

        {/* Center Mic Icon with Theme-Native Ripple */}
        <div className="relative w-20 h-20 flex items-center justify-center my-2">
          {state === "listening" && (
            <>
              <span className="absolute inset-0 rounded-full bg-primary/15 animate-ping opacity-60 pointer-events-none" />
              <span className="absolute -inset-1.5 rounded-full bg-primary/10 animate-pulse pointer-events-none" />
            </>
          )}

          <button
            onClick={state === "listening" ? () => triggerAutoParse(transcriptRef.current) : startSession}
            disabled={state === "processing" || state === "done"}
            className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center transition-all duration-200 active:scale-95 shadow-md ${
              state === "error"
                ? "bg-destructive/15 text-destructive border border-destructive/30 hover:bg-destructive/20 cursor-pointer"
                : state === "done"
                ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                : state === "processing"
                ? "bg-primary/15 text-primary border border-primary/30"
                : "bg-primary text-primary-foreground shadow-primary/25 hover:brightness-105 cursor-pointer"
            }`}
          >
            {state === "processing" ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : state === "done" ? (
              <CheckCircle2 className="w-7 h-7" />
            ) : state === "error" ? (
              <RotateCcw className="w-6 h-6" />
            ) : (
              <Mic className="w-7 h-7" />
            )}
          </button>
        </div>

        {/* Status Header */}
        <div className="text-center mt-1 mb-2 px-2 flex flex-col items-center">
          <h3 className="text-base font-semibold text-foreground tracking-tight">
            {state === "listening"
              ? "Listening..."
              : state === "processing"
              ? "Parsing..."
              : state === "done"
              ? "Ready to review"
              : "Didn't catch that"}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-[240px]">
            {state === "listening"
              ? transcript
                ? "Parsing automatically when you stop speaking..."
                : "Speak clearly, e.g. 'Coffee ₦2,500'"
              : state === "processing"
              ? resolvedModelName
                ? `Extracting with ${resolvedModelName}...`
                : "Extracting amount & category..."
              : state === "done"
              ? "Opening details..."
              : errorMsg || "Tap to try speaking again"}
          </p>

          {/* Active AI Model Badge from Settings */}
          {resolvedModelName && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-[10px] font-medium text-primary">
              <Sparkles size={10} className="shrink-0" />
              <span className="truncate max-w-[180px]">{resolvedModelName}</span>
            </div>
          )}
        </div>

        {/* Live Speech Recognition Transcript */}
        {transcript ? (
          <div className="w-full mt-2 py-2 px-3 bg-muted/60 border border-border/50 rounded-2xl text-center">
            <p className="text-xs font-medium text-foreground italic leading-relaxed break-words">
              "{transcript}"
            </p>
          </div>
        ) : state === "listening" ? (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground/70 mt-1">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span>Waiting for voice input...</span>
          </div>
        ) : null}

        {/* Error Retry Button */}
        {state === "error" && (
          <button
            onClick={startSession}
            className="mt-3 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <RotateCcw size={13} />
            Try again
          </button>
        )}
      </div>
    </>,
    document.body
  );
}
