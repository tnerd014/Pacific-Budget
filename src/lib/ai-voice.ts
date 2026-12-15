/**
 * ai-voice.ts
 * Voice-to-Transaction Parser.
 *
 * 1. Wraps the browser's Web Speech API (SpeechRecognition) to capture voice.
 * 2. Sends the transcript to the configured AI provider (text completion)
 *    using the same API key / provider as the Scan Receipt feature.
 * 3. Returns a ParsedShareTransaction that can pre-fill the Transaction Dialog.
 *
 * No vision API is needed — this is pure text completion.
 * Compatible with all five providers: Gemini, OpenAI, Anthropic, Grok, Groq.
 */

import { detectProvider } from "./ai-parser";
import type { ParsedShareTransaction } from "./share-intent";

export function isSpeechRecognitionSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    (!!window.SpeechRecognition ||
      !!window.webkitSpeechRecognition ||
      !!(window as any).Capacitor?.isNativePlatform?.())
  );
}

// ─── Browser Speech Recognition ─────────────────────────────────────────────

/**
 * Start a voice capture session.
 * Calls `onTranscript` with live interim results, then resolves with the final transcript.
 */
export function startVoiceCapture(
  onTranscript: (text: string, isFinal: boolean) => void,
  onError: (msg: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!isSpeechRecognitionSupported()) {
      const msg =
        "Voice input is not supported in this browser. Please use Chrome or Edge.";
      onError(msg);
      reject(new Error(msg));
      return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SR();

    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = "";
    let resolved = false;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalTranscript += res[0].transcript;
          onTranscript(finalTranscript, true);
        } else {
          interim += res[0].transcript;
          onTranscript(finalTranscript + interim, false);
        }
      }
    };

    recognition.onend = () => {
      if (!resolved) {
        resolved = true;
        if (finalTranscript.trim()) {
          resolve(finalTranscript.trim());
        } else {
          const msg = "No speech detected. Please try again.";
          onError(msg);
          reject(new Error(msg));
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (resolved) return;
      resolved = true;
      let msg = "Voice recognition failed.";
      if (event.error === "no-speech") msg = "No speech detected. Please try again.";
      else if (event.error === "audio-capture") msg = "Microphone not found or not accessible.";
      else if (event.error === "not-allowed") msg = "Microphone access denied. Please allow microphone in browser settings.";
      else if (event.error === "network") msg = "Network error during voice recognition.";
      onError(msg);
      reject(new Error(msg));
    };

    recognition.start();

    // Expose stop handle via side-channel (attach to promise object)
    (resolve as any).__stop = () => {
      resolved = true;
      try { recognition.stop(); } catch { /* ignore */ }
    };
  });
}

// ─── AI Text Parsing ──────────────────────────────────────────────────────────

function buildVoicePrompt(
  transcript: string,
  incomeCategories: string[],
  expenseCategories: string[],
  today: string,
): string {
  return `You are a personal finance assistant. The user can speak in ANY language (English, French, Spanish, German, Yoruba, Hausa, Pidgin, Arabic, Chinese, etc.). Extract the transaction details and intent accurately regardless of the language spoken.

Today's date: ${today}
Available Income Categories: ${incomeCategories.join(", ")}
Available Expense Categories: ${expenseCategories.join(", ")}

User's spoken note: "${transcript}"

Return ONLY valid JSON with this EXACT structure:
{
  "type": "expense",
  "date": "YYYY-MM-DD",
  "name": "Short descriptive name",
  "category": "Best matching category from lists above",
  "amount": 0
}

Rules:
1. "type": Determine the intent regardless of language:
   - "expense": Money spent for goods, services, shopping, bills, food, groceries.
   - "income": Money earned, salary, received, wages, sales revenue, gifts.
   - "transfer": Moving money between user's own accounts or banks.
   - "advance": Money paid on behalf of someone else or lent to someone (e.g. "I paid for Dave", "lent money to Sarah").
   - "reimbursement": Money returned or refunded back to the user by a friend, colleague, or company (e.g. "Dave paid me back").
2. "date": Infer relative dates ("yesterday", "hier", "ayer", "last Friday") relative to Today's date (${today}). Default to ${today}.
3. "name": Extract a concise transaction title (3-5 words max).
4. "category": Pick the best matching category from the income or expense categories list above.
5. "amount": Extract any numerical amount mentioned. If no amount is given, use 0.
6. Return ONLY raw JSON. No markdown code fences. No extra text.`;
}

async function callAiText(
  prompt: string,
  apiKey: string,
  provider: string,
  model?: string,
): Promise<string> {
  if (provider === "gemini") {
    const targetModel = model || "gemini-2.0-flash";
    let res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "Return ONLY raw JSON. No markdown code fences." }] },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0 },
        }),
      },
    );
    if (!res.ok && targetModel !== "gemini-1.5-flash") {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: "Return ONLY raw JSON. No markdown code fences." }] },
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0 },
          }),
        },
      );
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Gemini error: ${(err as any)?.error?.message || res.statusText}`);
    }
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }

  if (provider === "openai") {
    const targetModel = model || "gpt-4o-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0,
        messages: [
          { role: "system", content: "Return ONLY valid JSON. No markdown." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`OpenAI error: ${(err as any)?.error?.message || res.statusText}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }

  if (provider === "anthropic") {
    const targetModel = model || "claude-3-5-sonnet-20241022";
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: targetModel,
        max_tokens: 512,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Anthropic error: ${(err as any)?.error?.message || res.statusText}`);
    }
    const data = await res.json();
    return data.content?.[0]?.text || "";
  }

  if (provider === "grok") {
    const targetModel = model || "grok-3";
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0,
        messages: [
          { role: "system", content: "Return ONLY valid JSON. No markdown." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Grok error: ${(err as any)?.error?.message || res.statusText}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }

  if (provider === "groq") {
    const targetModel = model || "llama-3.3-70b-versatile";
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0,
        messages: [
          { role: "system", content: "Return ONLY valid JSON. No markdown." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Groq error: ${(err as any)?.error?.message || res.statusText}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }

  if (provider === "ollama") {
    const targetModel = model || "llama3.2";
    const base = apiKey?.trim().startsWith("http")
      ? apiKey.trim().replace(/\/v1.*$/, "")
      : "http://localhost:11434";
    const res = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0,
        messages: [
          { role: "system", content: "Return ONLY valid JSON. No markdown." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      throw new Error(`Ollama error: ${res.status}: ${err}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }

  if (provider === "webllm") {
    const { streamInAppChat } = await import("./offline-ai-service");
    return await streamInAppChat({
      modelId: model || "SmolLM2-360M-Instruct-q4f16_1-MLC",
      messages: [
        { role: "system", content: "Return ONLY valid JSON. No markdown." },
        { role: "user", content: prompt },
      ],
      onChunk: () => {},
    });
  }

  throw new Error("Unsupported AI provider for voice parsing.");
}

/**
 * Smart Category Resolver
 * Intelligently maps suggested category or transcript text to the best matching category
 * from available user categories.
 */
export function resolveBestCategory(
  suggestedCategory: string,
  fullText: string,
  availableCategories: string[],
  fallbackCategory?: string,
): string {
  if (!availableCategories || availableCategories.length === 0) {
    return fallbackCategory || "Uncategorised";
  }

  const rawSuggested = (suggestedCategory || "").trim().toLowerCase();
  const rawText = (fullText || "").trim().toLowerCase();

  // 1. Exact Match (case-insensitive)
  if (rawSuggested) {
    const exactMatch = availableCategories.find(
      (c) => c.trim().toLowerCase() === rawSuggested
    );
    if (exactMatch) return exactMatch;
  }

  // 2. Substring & Word Containment Match
  if (rawSuggested) {
    const containsMatch = availableCategories.find((c) => {
      const catLower = c.trim().toLowerCase();
      return (
        rawSuggested.includes(catLower) ||
        catLower.includes(rawSuggested)
      );
    });
    if (containsMatch) return containsMatch;
  }

  // 3. Keyword / Synonym Mapping Dictionary (Multilingual)
  const KEYWORD_MAP: Record<string, string[]> = {
    food: [
      // English
      "groceries", "grocery", "food", "restaurant", "dining", "dinner", "lunch",
      "breakfast", "supper", "snack", "coffee", "cafe", "pizza", "burger", "eat",
      "supermarket", "kitchen", "bakery", "meat", "drinks", "beverage", "takeaway",
      "takeout", "fast food", "canteen", "buka", "pepper soup", "rice",
      // French
      "nourriture", "repas", "épicerie", "déjeuner", "dîner", "petit-déjeuner",
      "restaurant", "boulangerie", "café",
      // Spanish
      "comida", "alimentos", "desayuno", "almuerzo", "cena", "restaurante",
      "supermercado", "panadería",
      // Portuguese
      "alimentação", "refeição", "almoço", "jantar", "café da manhã",
      // Pidgin / Yoruba
      "chop", "chop money", "eba", "fufu", "puff puff", "suya", "akara",
    ],
    transport: [
      // English
      "fuel", "gas", "petrol", "transport", "transportation", "uber", "bolt", "taxi",
      "cab", "bus", "fare", "flight", "train", "ride", "car", "mechanic", "parking",
      "auto", "commute", "brt", "okada", "danfo", "keke", "tricycle", "driver",
      // French
      "transport", "carburant", "essence", "taxi", "bus", "trajet", "voiture",
      // Spanish
      "transporte", "gasolina", "autobús", "taxi", "coche", "viaje",
      // Yoruba / Pidgin
      "moto", "keke napep", "fare",
    ],
    utilities: [
      // English
      "bill", "bills", "utility", "utilities", "electricity", "nepa", "phcn", "water",
      "power", "internet", "data", "wifi", "recharge", "airtime", "subscription",
      "tv", "dstv", "gotv", "cable", "phone bill", "gas bill", "steam",
      // French
      "facture", "électricité", "eau", "internet", "abonnement", "recharge",
      // Spanish
      "factura", "electricidad", "agua", "suscripción", "recarga",
      // Pidgin
      "light bill", "phcn bill", "data subscription",
    ],
    shopping: [
      // English
      "shopping", "clothes", "clothing", "wear", "shirt", "pants", "shoes", "bag",
      "bags", "electronics", "phone", "gadget", "mall", "amazon", "store", "purchase",
      "order", "delivery", "online", "jumia", "konga",
      // French
      "achats", "vêtements", "habits", "magasin", "chaussures",
      // Spanish
      "compras", "ropa", "tienda", "calzado",
      // Pidgin / Yoruba
      "buy things", "market", "oja",
    ],
    education: [
      // English
      "school", "fees", "tuition", "education", "course", "book", "books", "class",
      "exam", "college", "university", "academy", "training", "learning", "lessons",
      "tutorial", "school fees", "jamb", "waec", "neco",
      // French
      "école", "frais de scolarité", "formation", "cours", "livre",
      // Spanish
      "escuela", "colegio", "colegiatura", "educación", "libro",
      // Yoruba
      "eko", "iwe",
    ],
    health: [
      // English
      "health", "medical", "doctor", "hospital", "clinic", "pharmacy", "drug",
      "drugs", "medicine", "wellness", "fitness", "dentist", "gym", "checkup",
      "laboratory", "test", "scan", "surgery",
      // French
      "santé", "médecin", "hôpital", "pharmacie", "médicaments",
      // Spanish
      "salud", "médico", "hospital", "farmacia", "medicamentos",
      // Yoruba / Pidgin
      "hospital", "drug", "injection",
    ],
    entertainment: [
      // English
      "entertainment", "movie", "cinema", "fun", "outing", "game", "games", "party",
      "event", "sports", "music", "concert", "recreation", "netflix", "spotify",
      "streaming", "nightclub", "bar",
      // French
      "divertissement", "film", "cinéma", "jeu", "fête", "sport",
      // Spanish
      "entretenimiento", "película", "cine", "juego", "fiesta",
    ],
    housing: [
      // English
      "rent", "house", "housing", "apartment", "lease", "mortgage", "repair",
      "maintenance", "furniture", "caretaker", "landlord", "property", "estate",
      "plumber", "electrician",
      // French
      "loyer", "maison", "appartement", "réparation", "meubles",
      // Spanish
      "alquiler", "casa", "apartamento", "reparación", "muebles",
    ],
    income: [
      // English
      "salary", "paycheck", "wage", "income", "bonus", "freelance", "stipend",
      "allowance", "commission", "gift", "reimbursement", "dividend", "payment",
      "earnings", "profit", "sales", "revenue",
      // French
      "salaire", "revenu", "bénéfice", "bonus", "commission",
      // Spanish
      "salario", "ingresos", "ganancias", "comisión", "pago",
      // Pidgin / Yoruba
      "owo", "money enter", "credit alert",
    ],
    advance: [
      // English
      "lent", "loan", "advance", "behalf", "credit", "borrowed", "fronted",
      "helped out", "covered for", "paid for someone",
      // French
      "prêté", "avancé", "payé pour",
      // Spanish
      "préstamo", "adelanto", "pagué por",
    ],
    reimbursement: [
      // English
      "paid back", "refund", "repaid", "reimbursed", "returned money", "settled",
      "paid me back",
      // French
      "remboursé", "rendu l'argent",
      // Spanish
      "devolvió", "reembolsó",
    ],
    transfer: [
      // English
      "transfer", "moved", "sent", "wire", "bank transfer", "shifted",
      // French
      "transféré", "virement",
      // Spanish
      "transferido", "enviado",
    ],
  };

  const combinedSearch = `${rawSuggested} ${rawText}`;

  for (const [keyGroup, keywords] of Object.entries(KEYWORD_MAP)) {
    const hasKeywordInText = keywords.some((kw) => combinedSearch.includes(kw));
    if (hasKeywordInText) {
      const matchedCat = availableCategories.find((c) => {
        const cLower = c.toLowerCase();
        return (
          cLower.includes(keyGroup) ||
          keywords.some((kw) => cLower.includes(kw))
        );
      });
      if (matchedCat) return matchedCat;
    }
  }

  // 4. Word Overlap Match
  const textWords = combinedSearch.split(/\s+/).filter((w) => w.length > 2);
  let bestScore = 0;
  let bestScoreCat: string | null = null;

  for (const cat of availableCategories) {
    const catWords = cat.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    let score = 0;
    for (const tw of textWords) {
      if (catWords.some((cw) => cw.includes(tw) || tw.includes(cw))) {
        score++;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestScoreCat = cat;
    }
  }

  if (bestScoreCat) return bestScoreCat;

  // 5. Look for fallback categories (e.g. "Other...", "Uncategorised")
  const otherCat = availableCategories.find(
    (c) =>
      c.toLowerCase().includes("other") ||
      c.toLowerCase().includes("uncategorised") ||
      c.toLowerCase().includes("miscellaneous")
  );
  if (otherCat) return otherCat;

  // 6. Default to first category if nothing else matches
  return fallbackCategory || availableCategories[0];
}

function parseVoiceJson(
  rawText: string,
  incomeCategories: string[],
  expenseCategories: string[],
  today: string,
): ParsedShareTransaction {
  let clean = rawText.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("AI returned an unexpected format. Please try again.");
  }
  clean = clean.slice(start, end + 1);

  let raw: any;
  try {
    raw = JSON.parse(clean);
  } catch {
    throw new Error("Could not parse AI response. Please try again.");
  }

  const validTypes = ["expense", "income", "transfer", "advance", "reimbursement"];
  const type = validTypes.includes(raw.type) ? raw.type : "expense";

  let dateStr = String(raw.date || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    dateStr = today;
  }

  const list = type === "income" ? incomeCategories : expenseCategories;
  const name = String(raw.name || "Voice Entry").trim();
  const rawCat = String(raw.category || "").trim();
  const category = resolveBestCategory(
    rawCat,
    `${name} ${rawText}`,
    list,
    type === "income" ? "Other Income" : "Uncategorised"
  );

  let amount = 0;
  if (typeof raw.amount === "number") {
    amount = Math.abs(raw.amount);
  } else if (typeof raw.amount === "string") {
    amount = Math.abs(parseFloat(String(raw.amount).replace(/[^0-9.]/g, ""))) || 0;
  }

  return { type, date: dateStr, name, category, amount, notes: "Added via voice" };
}

// ─── Main Export ──────────────────────────────────────────────────────────────

/**
 * Parse a spoken transcript into a transaction using the configured AI provider.
 * Returns a ParsedShareTransaction that can directly pre-fill the Transaction Dialog.
 */
export async function parseVoiceTranscript(
  transcript: string,
  apiKey: string | undefined,
  incomeCategories: string[],
  expenseCategories: string[],
  selectedModel?: string,
  providerOverride?: string,
): Promise<ParsedShareTransaction> {
  const today = new Date().toISOString().slice(0, 10);

  // If no API key (and not offline WebLLM), attempt a simple heuristic parse (best-effort offline)
  if (!apiKey?.trim() && providerOverride !== "webllm") {
    return parseHeuristic(transcript, incomeCategories, expenseCategories, today);
  }

  const provider =
    providerOverride && providerOverride !== "unknown" && providerOverride !== "auto"
      ? providerOverride
      : detectProvider(apiKey || "");

  if (provider === "unknown" && providerOverride !== "webllm") {
    return parseHeuristic(transcript, incomeCategories, expenseCategories, today);
  }

  const prompt = buildVoicePrompt(transcript, incomeCategories, expenseCategories, today);
  const raw = await callAiText(prompt, apiKey || "", provider, selectedModel);
  return parseVoiceJson(raw, incomeCategories, expenseCategories, today);
}

/**
 * Heuristic offline parse — does a best-effort extraction without AI.
 * Used when no API key is configured.
 */
function parseHeuristic(
  transcript: string,
  incomeCategories: string[],
  expenseCategories: string[],
  today: string,
): ParsedShareTransaction {
  const text = transcript.toLowerCase();

  // Date detection
  let date = today;
  if (text.includes("yesterday") || text.includes("hier") || text.includes("ayer")) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    date = d.toISOString().slice(0, 10);
  }

  // Type detection with multilingual intent keywords
  let type: "expense" | "income" | "transfer" | "advance" | "reimbursement" = "expense";
  if (
    text.includes("income") || text.includes("earned") || text.includes("earn") ||
    text.includes("salary") || text.includes("paid me") || text.includes("received") ||
    text.includes("gagné") || text.includes("recibí") || text.includes("ingreso")
  ) {
    type = "income";
  } else if (
    text.includes("transfer") || text.includes("transferred") || text.includes("moved to") ||
    text.includes("transféré") || text.includes("transferido")
  ) {
    type = "transfer";
  } else if (
    text.includes("on behalf") || text.includes("for john") || text.includes("for friend") ||
    text.includes("paid for someone") || text.includes("lent") || text.includes("prêté")
  ) {
    type = "advance";
  } else if (
    text.includes("paid me back") || text.includes("refund") || text.includes("reimbursed") ||
    text.includes("returned money") || text.includes("remboursé")
  ) {
    type = "reimbursement";
  }

  // Amount detection
  const amountMatch = transcript.match(/[\d,]+(?:\.\d{1,2})?/);
  const amount = amountMatch
    ? parseFloat(amountMatch[0].replace(/,/g, ""))
    : 0;

  // Name — take first meaningful noun phrase after keywords
  const nameMatch = transcript.replace(/^(expense|income|i bought|i spent|i paid for|j'ai acheté|compré)/i, "").trim();
  const name = nameMatch
    .split(/[.,!?]/)[0]
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40) || "Voice Entry";

  // Category — smart resolver with synonym dictionary
  const list = type === "income" ? incomeCategories : expenseCategories;
  const category = resolveBestCategory(
    "",
    `${name} ${transcript}`,
    list,
    type === "income" ? "Other Income" : "Uncategorised"
  );

  return { type, date, name, category, amount, notes: "Added via voice" };
}
