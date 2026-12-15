import { getBudgetState } from "./budget-store";
import { synthesizeAiSpeech, playAudioBlob, stopAiSpeech, type CloudAiVoice } from "./ai-tts";
import { resolveEffectiveLanguage } from "./i18n";

const IS_CAPACITOR =
  typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();

export interface UnifiedVoice {
  id: string; // name or voiceURI or index
  name: string;
  lang: string;
  voiceIndex?: number; // for capacitor native TTS
}

let cachedCapacitorVoices: UnifiedVoice[] = [];

/**
 * Fetch available TTS voices on both Web and Native Android via Capacitor TextToSpeech.
 */
export async function getUnifiedVoices(): Promise<UnifiedVoice[]> {
  if (IS_CAPACITOR) {
    try {
      const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
      const res = await TextToSpeech.getSupportedVoices();
      if (res && res.voices && res.voices.length > 0) {
        cachedCapacitorVoices = res.voices.map((v: any, index: number) => ({
          id: v.name || v.voiceURI || String(index),
          name: v.name || `Voice ${index + 1}`,
          lang: v.lang || "en-US",
          voiceIndex: index,
        }));
        return cachedCapacitorVoices;
      }
    } catch (err) {
      console.warn("Capacitor TextToSpeech.getSupportedVoices error:", err);
    }
  }

  // Fallback to WebSpeech API (Desktop / Browser)
  if (typeof window !== "undefined" && window.speechSynthesis) {
    const list = window.speechSynthesis.getVoices() || [];
    return list.map((v) => ({
      id: v.name || v.voiceURI,
      name: v.name,
      lang: v.lang,
    }));
  }

  return [];
}

/**
 * Stops all speech output across Cloud AI audio, Capacitor TTS, and WebSpeech.
 */
export function stopAllSpeech(): void {
  stopAiSpeech();
  if (IS_CAPACITOR) {
    import("@capacitor-community/text-to-speech").then(({ TextToSpeech }) => {
      TextToSpeech.stop().catch(() => {});
    }).catch(() => {});
  }
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

/**
 * Speaks text using native device text-to-speech engine.
 */
async function speakNativeDeviceText(
  text: string,
  voicePreference: string = "system-default",
  options?: { rate?: number; pitch?: number; volume?: number }
): Promise<void> {
  const rate = options?.rate ?? 0.96;
  const pitch = options?.pitch ?? (voicePreference.includes("male") ? 0.95 : 1.12);
  const volume = options?.volume ?? 1.0;
  const appLanguage = resolveEffectiveLanguage(getBudgetState()?.appLanguage || "en-US");

  if (IS_CAPACITOR) {
    try {
      const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
      await TextToSpeech.stop().catch(() => {});

      let voices = cachedCapacitorVoices;
      if (voices.length === 0) {
        voices = await getUnifiedVoices();
      }

      let selectedVoiceIndex: number | undefined = undefined;
      let targetLang = appLanguage;

      const langPrefix = appLanguage.split("-")[0].toLowerCase();
      const isMatchingLang = (v: any) =>
        !v.lang || v.lang.toLowerCase().startsWith(langPrefix);

      if (voices.length > 0) {
        const lowerPref = voicePreference.toLowerCase();
        let found = voices.find(
          (v) => (v.id.toLowerCase() === lowerPref || v.name.toLowerCase() === lowerPref) && isMatchingLang(v)
        );

        if (!found && voicePreference !== "system-default") {
          let keywords: string[] = [];
          if (voicePreference === "uk-female") {
            keywords = ["victoria", "sonia", "en-gb", "uk", "female"];
          } else if (voicePreference === "google-android") {
            keywords = ["google us english", "google uk english", "google", "female"];
          } else if (voicePreference === "natural-male") {
            keywords = ["guy", "alex", "george", "male", "man"];
          } else if (voicePreference === "sweet-female") {
            keywords = ["jenny", "aria", "ana", "sonia", "samantha", "female"];
          }

          for (const kw of keywords) {
            found = voices.find(
              (v) => isMatchingLang(v) && (v.name.toLowerCase().includes(kw) || v.lang.toLowerCase().includes(kw))
            );
            if (found) break;
          }
        }

        if (!found) {
          found = voices.find((v) => isMatchingLang(v));
        }

        if (found) {
          selectedVoiceIndex = found.voiceIndex;
          if (found.lang) targetLang = found.lang;
        }
      }

      await TextToSpeech.speak({
        text,
        lang: targetLang,
        rate,
        pitch,
        volume,
        voice: selectedVoiceIndex,
      });
      return;
    } catch (e) {
      console.error("Capacitor TextToSpeech error, falling back to web:", e);
    }
  }

  // WebSpeech API fallback for Desktop/Web
  if (typeof window === "undefined" || !window.speechSynthesis) return;

  try {
    window.speechSynthesis.cancel();
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();

    const u = new SpeechSynthesisUtterance(text);
    u.lang = appLanguage;
    u.rate = rate;
    u.pitch = pitch;
    u.volume = volume;

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const lowerName = (v: SpeechSynthesisVoice) => v.name.toLowerCase();
      let bestVoice = voices.find(
        (v) => v.name === voicePreference || v.voiceURI === voicePreference
      );

      const langPrefix = appLanguage.split("-")[0].toLowerCase();
      const isMatchingLang = (v: SpeechSynthesisVoice) =>
        !v.lang || v.lang.toLowerCase().startsWith(langPrefix);

      if (!bestVoice) {
        let keywords: string[] = [];
        if (voicePreference === "uk-female") {
          keywords = ["natural", "neural", "online", "victoria", "sonia", "google uk english female", "en-gb", "female"];
        } else if (voicePreference === "google-android") {
          keywords = ["natural", "neural", "google us english", "google uk english", "google", "female"];
        } else if (voicePreference === "natural-male") {
          keywords = ["natural", "neural", "online", "guy", "christopher", "alex", "george", "male", "man"];
        } else if (voicePreference === "sweet-female") {
          keywords = ["natural", "neural", "online", "jenny", "aria", "ana", "sonia", "samantha", "karen", "google us english", "female"];
        } else {
          // General best voice: look for modern natural/neural voices first
          keywords = ["natural", "neural", "online", "google", "jenny", "samantha"];
        }

        // Try matching high-quality natural/online voices in user's language first
        for (const kw of keywords) {
          bestVoice = voices.find(
            (v) => isMatchingLang(v) && lowerName(v).includes(kw) && !lowerName(v).includes("desktop")
          );
          if (bestVoice) break;
        }

        // Fallback search in user's language without excluding desktop
        if (!bestVoice) {
          for (const kw of keywords) {
            bestVoice = voices.find(
              (v) => isMatchingLang(v) && lowerName(v).includes(kw)
            );
            if (bestVoice) break;
          }
        }

        // General fallback in user's language
        if (!bestVoice) {
          bestVoice = voices.find((v) => isMatchingLang(v));
        }
      }

      if (bestVoice) {
        u.voice = bestVoice;
        if (bestVoice.lang) u.lang = bestVoice.lang;
      }
    }

    return new Promise((resolve) => {
      u.onend = () => resolve();
      u.onerror = (e) => {
        console.error("Web Speech utterance error:", e);
        resolve();
      };
      window.speechSynthesis.speak(u);
    });
  } catch (err) {
    console.error("Web Speech error:", err);
  }
}

/**
 * Speak text using either Studio Cloud AI Voice (OpenAI TTS-1) or native Device Voice based on user settings.
 */
export async function speakUnifiedText(
  text: string,
  voicePreference: string = "system-default",
  options?: { rate?: number; pitch?: number; volume?: number; forceEngine?: "cloud-ai" | "device" }
): Promise<void> {
  const state = getBudgetState();
  const engine = options?.forceEngine ?? state.aiVoiceEngine ?? "cloud-ai";

  // If Studio Cloud AI Voice is preferred, check for OpenAI key
  if (engine === "cloud-ai") {
    const openaiKey = state.aiKeys?.find((k) => k.provider === "openai")?.key ||
      (state.aiConfig?.provider === "openai" ? state.aiConfig.apiKey : "") ||
      state.aiApiKey;

    if (openaiKey) {
      try {
        const cloudVoice: CloudAiVoice = (state.aiCloudVoice as CloudAiVoice) || "nova";
        const audioBlob = await synthesizeAiSpeech(text, openaiKey, cloudVoice);
        await playAudioBlob(audioBlob);
        return;
      } catch (err) {
        console.warn("[tts-helper] Cloud AI speech synthesis failed, falling back to device voice:", err);
      }
    } else {
      console.info("[tts-helper] No OpenAI key found for Studio AI voice. Falling back to native device voice.");
    }
  }

  // Graceful fallback or direct native device speech
  return speakNativeDeviceText(text, voicePreference, options);
}

