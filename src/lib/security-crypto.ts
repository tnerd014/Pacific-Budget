/**
 * Security and cryptographic utilities for PIN and Security Question recovery.
 */

export function generateSalt(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function hashSecurityAnswer(answer: string, salt: string): Promise<string> {
  const normalized = normalizeAnswer(answer);
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized + ":" + salt);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifySecurityAnswer(
  candidateAnswer: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!candidateAnswer || !salt || !expectedHash) return false;
  const candidateHash = await hashSecurityAnswer(candidateAnswer, salt);
  return candidateHash === expectedHash;
}

export const PRESET_SECURITY_QUESTIONS = [
  "What was the name of your first school?",
  "In what city or town did your parents meet?",
  "What was the make and model of your first car?",
  "What was the street name where you grew up?",
  "What was the name of your favorite childhood teacher?",
  "What was your first job title?",
  "What is your all-time favorite movie or book?",
] as const;
