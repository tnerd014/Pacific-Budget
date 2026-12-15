/**
 * ai-tts.ts
 * Studio-Grade Cloud AI Text-To-Speech Engine (OpenAI TTS-1 / TTS-1-HD).
 * Provides natural human inflection, emotional cadence, and persona selection.
 */

export type CloudAiVoice = "nova" | "alloy" | "echo" | "fable" | "onyx" | "shimmer" | "ash" | "coral" | "sage";

export interface CloudVoiceOption {
  id: CloudAiVoice;
  name: string;
  gender: "female" | "male" | "neutral";
  description: string;
  previewSample: string;
}

export const CLOUD_VOICE_OPTIONS: CloudVoiceOption[] = [
  {
    id: "nova",
    name: "Nova (ChatGPT Default)",
    gender: "female",
    description: "Warm, energetic, and natural conversational tone.",
    previewSample: "Hello! I am your Pacific Budget financial co-pilot.",
  },
  {
    id: "alloy",
    name: "Alloy (ChatGPT Classic)",
    gender: "neutral",
    description: "Balanced, clear, and versatile advisor tone.",
    previewSample: "Your net cash flow is positive this month.",
  },
  {
    id: "shimmer",
    name: "Shimmer",
    gender: "female",
    description: "Calm, expressive, and reassuring voice.",
    previewSample: "Let's review your savings targets together.",
  },
  {
    id: "coral",
    name: "Coral (ChatGPT Modern)",
    gender: "female",
    description: "Friendly, dynamic, and crystal-clear articulation.",
    previewSample: "I've analyzed your spending trends for this week.",
  },
  {
    id: "sage",
    name: "Sage",
    gender: "female",
    description: "Thoughtful, gentle, and polished pacing.",
    previewSample: "Here is your personalized budget recommendation.",
  },
  {
    id: "onyx",
    name: "Onyx",
    gender: "male",
    description: "Deep, authoritative, and professional tone.",
    previewSample: "Your upcoming planned bills have been accounted for.",
  },
  {
    id: "echo",
    name: "Echo",
    gender: "male",
    description: "Smooth, friendly, and grounded cadence.",
    previewSample: "Ready whenever you want to analyze your spending.",
  },
  {
    id: "ash",
    name: "Ash",
    gender: "male",
    description: "Confident, conversational, and direct inflection.",
    previewSample: "Looking good! Let's keep your expenses on track.",
  },
  {
    id: "fable",
    name: "Fable",
    gender: "neutral",
    description: "British-accented, elegant, and articulate inflection.",
    previewSample: "Here is your detailed category breakdown for today.",
  },
];

// Audio cache to prevent redundant API queries for identical texts
const audioBlobCache = new Map<string, Blob>();
let currentAudioElement: HTMLAudioElement | null = null;

/**
 * Synthesizes text into high-definition speech using OpenAI TTS API.
 */
export async function synthesizeAiSpeech(
  text: string,
  apiKey: string,
  voice: CloudAiVoice = "nova",
  speed = 1.0
): Promise<Blob> {
  const cleanText = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*#`_\-~]/g, "")
    .trim();

  if (!cleanText) {
    throw new Error("Text is empty after sanitization.");
  }

  const cacheKey = `${voice}_${speed}_${cleanText.slice(0, 100)}_${cleanText.length}`;
  if (audioBlobCache.has(cacheKey)) {
    return audioBlobCache.get(cacheKey)!;
  }

  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "tts-1",
      voice,
      input: cleanText,
      speed,
    }),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new Error(`OpenAI TTS Error (${res.status}): ${errJson?.error?.message || res.statusText}`);
  }

  const blob = await res.blob();
  if (audioBlobCache.size > 50) {
    const firstKey = audioBlobCache.keys().next().value;
    if (firstKey) audioBlobCache.delete(firstKey);
  }
  audioBlobCache.set(cacheKey, blob);
  return blob;
}

/**
 * Plays an audio blob in the browser with interruption handling.
 */
export async function playAudioBlob(blob: Blob): Promise<void> {
  stopAiSpeech();

  return new Promise((resolve, reject) => {
    try {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudioElement = audio;

      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (currentAudioElement === audio) {
          currentAudioElement = null;
        }
        resolve();
      };

      audio.onerror = (e) => {
        URL.revokeObjectURL(url);
        if (currentAudioElement === audio) {
          currentAudioElement = null;
        }
        reject(new Error("Audio playback failed"));
      };

      audio.play().catch((err) => {
        URL.revokeObjectURL(url);
        reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Stops any currently playing AI audio.
 */
export function stopAiSpeech(): void {
  if (currentAudioElement) {
    try {
      currentAudioElement.pause();
      currentAudioElement.currentTime = 0;
    } catch {
      // Ignore audio abort errors
    }
    currentAudioElement = null;
  }
}
