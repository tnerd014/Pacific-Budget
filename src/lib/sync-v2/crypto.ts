/**
 * webify-sync v2 — Mandatory Fail-Closed E2EE & Ephemeral QR Pairing Crypto
 * Upgrades ClipSync's sync security for financial ledger data:
 * - Short-lived (5 min) ephemeral QR pairing tokens
 * - ECDH (P-256) key exchange + HKDF-SHA256 + 6-digit SAS verification
 * - Mandatory AES-256-GCM full-frame encryption with AAD & sequence replay protection
 * - Fail-closed: throws if Web Crypto API is unavailable (never falls back to plaintext)
 */

export interface PairingQrPayload {
  v: 2;
  sid: string;
  pk: string; // base64url raw P-256 public key
  tok: string; // base64url 128-bit single-use nonce
  exp: number; // unix ms expiry
  lan: string[]; // candidate physical LAN host:port endpoints
  relay?: string; // optional zero-knowledge wss:// relay origin
}

export interface EncryptedEnvelope {
  v: 2;
  kid: string;
  ledgerId: string;
  seq: number;
  iv: string; // base64url 12-byte IV
  ct: string; // base64url AES-256-GCM ciphertext + auth tag
}

function assertWebCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
    throw new Error("Secure Web Crypto API is unavailable — sync refused (fail-closed).");
  }
  return globalThis.crypto.subtle;
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(buf);
  return toBase64Url(buf);
}

export async function generateEphemeralKeyPair(): Promise<{
  keyPair: CryptoKeyPair;
  publicKeyB64: string;
}> {
  const subtle = assertWebCrypto();
  const keyPair = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const rawPub = new Uint8Array(await subtle.exportKey("raw", keyPair.publicKey));
  return { keyPair, publicKeyB64: toBase64Url(rawPub) };
}

export async function derivePairingMaterials(
  ownPrivateKey: CryptoKey,
  peerPublicKeyB64: string,
  saltToken: string
): Promise<{ aesKey: CryptoKey; sasCode: string; rawKeyB64: string }> {
  const subtle = assertWebCrypto();
  const peerRaw = fromBase64Url(peerPublicKeyB64);
  const peerPub = await subtle.importKey(
    "raw",
    peerRaw.buffer as ArrayBuffer,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const sharedBits = await subtle.deriveBits(
    { name: "ECDH", public: peerPub },
    ownPrivateKey,
    256
  );

  const hkdfBase = await subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveBits", "deriveKey"]);
  const saltBytes = fromBase64Url(saltToken);

  const aesKey = await subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: saltBytes.buffer as ArrayBuffer,
      info: new TextEncoder().encode("webify-sync-v2-aes"),
    },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

  const rawKeyBytes = new Uint8Array(await subtle.exportKey("raw", aesKey));

  const sasBits = new Uint8Array(
    await subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes.buffer as ArrayBuffer,
        info: new TextEncoder().encode("webify-sync-v2-sas"),
      },
      hkdfBase,
      32
    )
  );
  const num =
    (((sasBits[0] << 24) | (sasBits[1] << 16) | (sasBits[2] << 8) | sasBits[3]) >>> 0) % 1000000;
  const sasCode = String(num).padStart(6, "0");

  return { aesKey, sasCode, rawKeyB64: toBase64Url(rawKeyBytes) };
}

export async function importAesKeyFromB64(rawKeyB64: string): Promise<CryptoKey> {
  const subtle = assertWebCrypto();
  const raw = fromBase64Url(rawKeyB64);
  return subtle.importKey("raw", raw.buffer as ArrayBuffer, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function buildAad(kid: string, ledgerId: string, seq: number): Uint8Array {
  return new TextEncoder().encode(`v2|${kid}|${ledgerId}|${seq}`);
}

export async function encryptEnvelope(
  aesKey: CryptoKey,
  kid: string,
  ledgerId: string,
  seq: number,
  payload: unknown
): Promise<EncryptedEnvelope> {
  const subtle = assertWebCrypto();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const aad = buildAad(kid, ledgerId, seq);

  const ctBuf = await subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv.buffer as ArrayBuffer,
      additionalData: aad.buffer as ArrayBuffer,
    },
    aesKey,
    plaintext
  );

  return {
    v: 2,
    kid,
    ledgerId,
    seq,
    iv: toBase64Url(iv),
    ct: toBase64Url(new Uint8Array(ctBuf)),
  };
}

export async function decryptEnvelope<T = unknown>(
  aesKey: CryptoKey,
  envelope: EncryptedEnvelope,
  lastSeenSeq: number
): Promise<T> {
  const subtle = assertWebCrypto();
  if (envelope.v !== 2) throw new Error("Unsupported sync envelope version");
  if (envelope.seq <= lastSeenSeq) {
    throw new Error(`Replay detected: seq ${envelope.seq} <= ${lastSeenSeq}`);
  }
  const iv = fromBase64Url(envelope.iv);
  const ct = fromBase64Url(envelope.ct);
  const aad = buildAad(envelope.kid, envelope.ledgerId, envelope.seq);

  const plainBuf = await subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv.buffer as ArrayBuffer,
      additionalData: aad.buffer as ArrayBuffer,
    },
    aesKey,
    ct.buffer as ArrayBuffer
  );

  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

export function buildPairingUri(payload: PairingQrPayload): string {
  const params = new URLSearchParams({
    v: "2",
    sid: payload.sid,
    pk: payload.pk,
    tok: payload.tok,
    exp: String(payload.exp),
    lan: payload.lan.join(","),
  });
  if (payload.relay) params.set("relay", payload.relay);
  return `webify-sync://pair?${params.toString()}`;
}

export function parsePairingUri(uri: string): PairingQrPayload {
  const trimmed = uri.trim();
  if (!trimmed.startsWith("webify-sync://pair?")) {
    throw new Error("Not a valid Pacific Budget v2 pairing QR code.");
  }
  const qs = trimmed.slice("webify-sync://pair?".length);
  const params = new URLSearchParams(qs);
  const v = Number(params.get("v"));
  const sid = params.get("sid") || "";
  const pk = params.get("pk") || "";
  const tok = params.get("tok") || "";
  const exp = Number(params.get("exp") || "0");
  const lanRaw = params.get("lan") || "";
  const relay = params.get("relay") || undefined;

  if (v !== 2 || !sid || !pk || !tok || !exp) {
    throw new Error("Incomplete pairing QR payload.");
  }
  if (Date.now() > exp) {
    throw new Error("Pairing QR code has expired (5-minute limit). Generate a fresh QR code on desktop.");
  }

  return {
    v: 2,
    sid,
    pk,
    tok,
    exp,
    lan: lanRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    relay,
  };
}
