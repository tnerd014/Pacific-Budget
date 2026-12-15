import { type AiProvider } from "./budget-store";

export async function transcribeAudio(audioBlob: Blob, apiKey: string, provider: AiProvider): Promise<string> {
  if (!apiKey) {
    throw new Error("API key is missing.");
  }

  let endpoint = "";
  let model = "";

  if (provider === "openai") {
    endpoint = "https://api.openai.com/v1/audio/transcriptions";
    model = "whisper-1";
  } else if (provider === "groq") {
    endpoint = "https://api.groq.com/openai/v1/audio/transcriptions";
    model = "whisper-large-v3"; // Groq's whisper model
  } else {
    throw new Error(`The ${provider} provider does not currently support audio transcription. Please add a Groq or OpenAI key in Settings to use Voice Input on desktop.`);
  }

  const ext = audioBlob.type?.includes("mp4")
    ? "audio.mp4"
    : audioBlob.type?.includes("ogg")
    ? "audio.ogg"
    : audioBlob.type?.includes("wav")
    ? "audio.wav"
    : "audio.webm";

  const formData = new FormData();
  formData.append("file", audioBlob, ext);
  formData.append("model", model);
  formData.append("response_format", "json");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!response.ok) {
    let errorText = "";
    try {
      const errJson = await response.json();
      errorText = errJson.error?.message || JSON.stringify(errJson);
    } catch {
      errorText = await response.text();
    }
    throw new Error(`Transcription failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  if (data.text) {
    return data.text;
  }
  
  throw new Error("No transcription returned from API.");
}
