import { Capacitor } from "@capacitor/core";
import { SocialLogin } from "@capgo/capacitor-social-login";
import { useWorkspaces } from "./workspace-store";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function getFilename() {
  const ws = useWorkspaces.getState();
  const active = ws.workspaces.find(w => w.id === ws.activeId);
  const safeName = (active?.name || "default").replace(/[^a-z0-9]/gi, '-').toLowerCase();
  return `pacific-budget-${safeName}.xlsx`;
}

// Refresh token persistence key (survives app restarts)
const REFRESH_TOKEN_KEY = "pb_google_refresh_token";

type TokenResp = { access_token: string; expires_in: number; error?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (resp: TokenResp) => void;
            error_callback?: (err: unknown) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

// ── In-memory token cache ─────────────────────────────────────────────────────
let cachedToken: { value: string; expiresAt: number } | null = null;
let storedRefreshToken: string | null = null;

async function getStoredRefreshToken(): Promise<string | null> {
  if (storedRefreshToken) return storedRefreshToken;
  if (window.electronAPI?.isElectron && window.electronAPI.secureReadString) {
    try {
      const sec = await window.electronAPI.secureReadString("google_refresh_token");
      if (sec) {
        storedRefreshToken = sec;
        // Clean up legacy plaintext key if it existed
        try { localStorage.removeItem(REFRESH_TOKEN_KEY); } catch {}
        return sec;
      }
    } catch {}
  }
  // Fallback to localStorage (web or legacy)
  try {
    const legacy = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (legacy) {
      storedRefreshToken = legacy;
      // If in Electron, migrate it now to safeStorage
      if (window.electronAPI?.isElectron && window.electronAPI.secureWriteString) {
        window.electronAPI.secureWriteString("google_refresh_token", legacy).catch(() => {});
        try { localStorage.removeItem(REFRESH_TOKEN_KEY); } catch {}
      }
      return legacy;
    }
  } catch {}
  return null;
}

async function saveRefreshToken(token: string | null) {
  storedRefreshToken = token;
  if (window.electronAPI?.isElectron) {
    try {
      if (token && window.electronAPI.secureWriteString) {
        await window.electronAPI.secureWriteString("google_refresh_token", token);
      } else if (!token && window.electronAPI.secureDeleteString) {
        await window.electronAPI.secureDeleteString("google_refresh_token");
      }
      // Always remove plaintext key from localStorage
      try { localStorage.removeItem(REFRESH_TOKEN_KEY); } catch {}
      return;
    } catch {}
  }
  // Web fallback
  try {
    if (token) {
      localStorage.setItem(REFRESH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {}
}

// ── GIS (browser OAuth) loader ────────────────────────────────────────────────
let gisLoading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("server"));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("GIS load failed")));
      return;
    }
    const s = document.createElement("script");
    s.src = GIS_SRC; s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("GIS load failed"));
    document.head.appendChild(s);
  });
  return gisLoading;
}

// ── Electron helpers ──────────────────────────────────────────────────────────

/** Try to silently refresh via the stored refresh_token. Returns true on success. */
async function tryElectronSilentRefresh(clientId: string): Promise<boolean> {
  const token = await getStoredRefreshToken();
  if (!token || !window.electronAPI?.isElectron) return false;
  try {
    const result = await window.electronAPI.googleRefreshToken(
      clientId,
      token
    );
    cachedToken = { value: result.accessToken, expiresAt: Date.now() + result.expiresIn * 1000 };
    return true;
  } catch {
    // Refresh token is invalid/revoked — clear it and force full re-login
    await saveRefreshToken(null);
    cachedToken = null;
    return false;
  }
}

// ── Main: getAccessToken ──────────────────────────────────────────────────────

/**
 * Returns a valid access token. Order of operations:
 *  1. Use cached token if still fresh (>2 min buffer)
 *  2. Silent refresh via refresh_token (Electron desktop, no popup)
 *  3. Full OAuth flow (browser popup / native)
 */
export async function getAccessToken(
  clientId: string,
  opts: { prompt?: "" | "consent" | "none"; forceRefresh?: boolean } = {}
): Promise<string> {
  if (!clientId) throw new Error("Missing Google OAuth Client ID");

  // Return cached token if still valid (2-minute buffer avoids edge-case expiry mid-request)
  if (!opts.forceRefresh && cachedToken && cachedToken.expiresAt > Date.now() + 120_000) {
    return cachedToken.value;
  }

  // ── Electron desktop path ──────────────────────────────────────────────────
  if (window.electronAPI?.isElectron) {
    // Try silent refresh first — no browser tab opened
    if (!opts.forceRefresh) {
      const refreshed = await tryElectronSilentRefresh(clientId);
      if (refreshed) return cachedToken!.value;
    }

    // Full sign-in flow (opens browser for consent)
    try {
      const result = await window.electronAPI.googleSignIn(clientId);
      cachedToken = { value: result.accessToken, expiresAt: Date.now() + result.expiresIn * 1000 };
      if (result.refreshToken) await saveRefreshToken(result.refreshToken);
      return result.accessToken;
    } catch (err) {
      throw err instanceof Error ? err : new Error("Desktop Google OAuth failed");
    }
  }

  // ── Capacitor native path ──────────────────────────────────────────────────
  if (Capacitor.isNativePlatform()) {
    try {
      await SocialLogin.initialize({ google: { webClientId: clientId, mode: "online" } });
      const res = await SocialLogin.login({
        provider: "google",
        options: { scopes: ["email", "profile", SCOPE] },
      });
      const accessToken = (res.result as any).accessToken;
      if (!accessToken?.token) {
        throw new Error(
          "No access token returned from native Google sign-in. " +
          "Check your Google Cloud Console has the drive.file scope on the OAuth consent screen and an Android client ID registered."
        );
      }
      const expiresAt = accessToken.expires
        ? new Date(accessToken.expires).getTime()
        : Date.now() + 3600 * 1000;
      cachedToken = { value: accessToken.token, expiresAt };
      return accessToken.token;
    } catch (err) {
      throw err instanceof Error ? err : new Error("Native Google OAuth failed");
    }
  }

  // ── Browser (GIS) path ─────────────────────────────────────────────────────
  await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) return reject(new Error(resp.error ?? "No token"));
        cachedToken = { value: resp.access_token, expiresAt: Date.now() + resp.expires_in * 1000 };
        resolve(resp.access_token);
      },
      error_callback: (err) => reject(err instanceof Error ? err : new Error("OAuth error")),
    });
    client.requestAccessToken({ prompt: opts.prompt ?? "" });
  });
}

export function signOut() {
  cachedToken = null;
  saveRefreshToken(null);
}

/** Fetch the signed-in Google user's email address using the userinfo endpoint. */
export async function getUserEmail(token: string): Promise<string | null> {
  try {
    const res = await fetch(
      "https://www.googleapis.com/oauth2/v3/userinfo",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return null;
    const data = await res.json() as { email?: string };
    return data.email ?? null;
  } catch {
    return null;
  }
}

// ── Drive API fetcher with auto-retry on 401/403 ──────────────────────────────

/**
 * Makes a Drive API fetch. On 401 or 403, clears the cached token and retries
 * ONCE with a fresh token. This permanently eliminates the 403 caused by stale
 * or expired access tokens.
 */
async function driveFetch(
  clientId: string,
  token: string,
  path: string,
  init: RequestInit = {},
  isRetry = false
): Promise<Response> {
  const res = await fetch(`https://www.googleapis.com/${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });

  if ((res.status === 401 || res.status === 403) && !isRetry) {
    // Token rejected — force a fresh one and retry exactly once
    cachedToken = null;
    const freshToken = await getAccessToken(clientId, { forceRefresh: true });
    return driveFetch(clientId, freshToken, path, init, true);
  }

  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`);
  return res;
}

// ── Public Drive helpers ──────────────────────────────────────────────────────

export async function findBudgetFile(
  token: string,
  clientId: string
): Promise<{ id: string; modifiedTime: string } | null> {
  const q = encodeURIComponent(`name='${getFilename()}' and trashed=false`);
  const res = await driveFetch(
    clientId, token,
    `drive/v3/files?q=${q}&spaces=drive&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`
  );
  const data = await res.json() as { files: { id: string; modifiedTime: string }[] };
  return data.files?.[0] ?? null;
}

export async function findCloudWorkspaces(
  token: string,
  clientId: string
): Promise<{ id: string; name: string; modifiedTime: string }[]> {
  const q = encodeURIComponent(`name contains 'pacific-budget' and name contains '.xlsx' and trashed=false`);
  const res = await driveFetch(
    clientId, token,
    `drive/v3/files?q=${q}&spaces=drive&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`
  );
  const data = await res.json() as { files: { id: string; name: string; modifiedTime: string }[] };
  return data.files || [];
}

/** Lightweight metadata-only poll — no file download. Used for cross-device stale detection. */
export async function getRemoteModifiedTime(
  token: string,
  fileId: string,
  clientId: string
): Promise<string | null> {
  try {
    const res = await driveFetch(clientId, token, `drive/v3/files/${fileId}?fields=modifiedTime`);
    const data = await res.json() as { modifiedTime: string };
    return data.modifiedTime ?? null;
  } catch {
    return null;
  }
}

function multipartBody(metadata: object, fileBuf: ArrayBuffer, boundary: string) {
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata) +
    `\r\n--${boundary}\r\nContent-Type: ${MIME}\r\n\r\n`,
  );
  const tail = enc.encode(`\r\n--${boundary}--`);
  const out = new Uint8Array(head.length + fileBuf.byteLength + tail.length);
  out.set(head, 0);
  out.set(new Uint8Array(fileBuf), head.length);
  out.set(tail, head.length + fileBuf.byteLength);
  return out;
}

export async function uploadBudgetFile(
  token: string,
  buf: ArrayBuffer,
  existingId: string | null,
  clientId: string
): Promise<string> {
  const boundary = "pb_" + Math.random().toString(36).slice(2);
  const metadata = {
    name: getFilename(),
    mimeType: MIME,
  };
  const body = multipartBody(existingId ? { name: getFilename() } : metadata, buf, boundary);
  const path = existingId
    ? `upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id`
    : `upload/drive/v3/files?uploadType=multipart&fields=id`;
  const res = await driveFetch(clientId, token, path, {
    method: existingId ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  const data = await res.json() as { id: string };
  return data.id;
}

export async function downloadBudgetFile(
  token: string,
  fileId: string,
  clientId: string
): Promise<ArrayBuffer> {
  const res = await driveFetch(clientId, token, `drive/v3/files/${fileId}?alt=media`);
  return await res.arrayBuffer();
}

export async function deleteBudgetFile(
  token: string,
  fileId: string,
  clientId: string
): Promise<void> {
  await driveFetch(clientId, token, `drive/v3/files/${fileId}`, {
    method: "DELETE"
  });
}

/** Rename an existing cloud budget file on Drive to prevent orphaned files */
export async function renameCloudBudgetFile(
  token: string,
  fileId: string,
  newWorkspaceName: string,
  clientId: string
): Promise<void> {
  const safeName = (newWorkspaceName || "default").replace(/[^a-z0-9]/gi, "-").toLowerCase();
  const newFilename = `pacific-budget-${safeName}.xlsx`;
  await driveFetch(clientId, token, `drive/v3/files/${fileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: newFilename }),
  });
}

export interface SyncedWorkspacesResult {
  totalFound: number;
  syncedCount: number;
  workspaces: { id: string; name: string }[];
  activePartialState: any | null;
  activeFileId: string | null;
  activeModifiedTime: string | null;
  connectedEmail: string | null;
}

/**
 * Discovers and restores ALL workspaces belonging to this Google Drive account.
 * Updates local workspace-store and populates localStorage for each workspace.
 */
export async function loadAllCloudWorkspaces(
  token: string,
  clientId: string
): Promise<SyncedWorkspacesResult> {
  const email = await getUserEmail(token);
  const foundFiles = await findCloudWorkspaces(token, clientId);

  if (!foundFiles || foundFiles.length === 0) {
    return {
      totalFound: 0,
      syncedCount: 0,
      workspaces: [],
      activePartialState: null,
      activeFileId: null,
      activeModifiedTime: null,
      connectedEmail: email,
    };
  }

  const wsStore = useWorkspaces.getState();
  const currentActiveId = wsStore.activeId;
  const currentActiveWs = wsStore.workspaces.find((w) => w.id === currentActiveId);

  const { importFromXlsxBuffer } = await import("./xlsx-sync");

  const syncedWorkspaces: { id: string; name: string }[] = [];
  let activePartialState: any = null;
  let activeFileId: string | null = null;
  let activeModifiedTime: string | null = null;

  for (const file of foundFiles) {
    let rawName = file.name.replace(/^pacific-budget-/, "").replace(/\.xlsx$/, "");
    const parsedName = rawName
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

    const { id: wsId } = useWorkspaces.getState().ensureWorkspace(parsedName);
    syncedWorkspaces.push({ id: wsId, name: parsedName });

    try {
      const buf = await downloadBudgetFile(token, file.id, clientId);
      const partial = await importFromXlsxBuffer(buf);

      const isActive =
        wsId === currentActiveId ||
        (!activePartialState && (
          currentActiveWs?.name.toLowerCase() === parsedName.toLowerCase() ||
          currentActiveWs?.name.toLowerCase() === "default workspace"
        ));

      if (isActive && !activePartialState) {
        activePartialState = partial;
        activeFileId = file.id;
        activeModifiedTime = file.modifiedTime;
      }

      if (typeof window !== "undefined") {
        const localKey = `pacific-budget-${wsId}`;
        const rawLocal = localStorage.getItem(localKey);
        let existingState: any = {};
        if (rawLocal) {
          try {
            existingState = JSON.parse(rawLocal)?.state || {};
          } catch {}
        }

        const updatedState = {
          ...existingState,
          ...partial,
          cloud: {
            ...(existingState.cloud || {}),
            driveFileId: file.id,
            lastSyncAt: file.modifiedTime || new Date().toISOString(),
            driveModifiedAt: file.modifiedTime || null,
            connectedEmail: email,
          },
        };

        localStorage.setItem(localKey, JSON.stringify({ state: updatedState, version: 0 }));
      }
    } catch (err) {
      console.warn(`Failed to import workspace ${parsedName} from Drive:`, err);
    }
  }

  return {
    totalFound: foundFiles.length,
    syncedCount: syncedWorkspaces.length,
    workspaces: syncedWorkspaces,
    activePartialState,
    activeFileId,
    activeModifiedTime,
    connectedEmail: email,
  };
}