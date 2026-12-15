"use strict";
/* eslint-disable @typescript-eslint/no-require-imports */
// @ts-ignore — electron types resolved at build time via tsconfig.electron.json
const { app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, nativeTheme } = require("electron");
const path = require("path");
const fs = require("fs/promises");
const { LanSyncHost, getPhysicalLanIps } = require("./lan-sync-server");
ipcMain.on('theme-changed', (event, theme) => {
    nativeTheme.themeSource = theme;
    // Update Window Controls Overlay symbol color for contrast
    if (mainWindow && process.platform === "win32") {
        const isDark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
        mainWindow.setTitleBarOverlay({
            color: "rgba(0, 0, 0, 0)",
            symbolColor: isDark ? "#ffffff" : "#000000",
            height: 40
        });
    }
});
const isDev = !app.isPackaged;
// GPU and memory flags for smooth 60/120fps scrolling and WebGPU offline AI
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-unsafe-webgpu");
app.commandLine.appendSwitch("enable-features", "Vulkan");
// Register custom protocol for Google OAuth callbacks
app.setAsDefaultProtocolClient("pacific-budget");
// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock)
    app.quit();
// eslint-disable-next-line prefer-const
let mainWindow = null;
let tray = null;
let isQuitting = false;
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        frame: false,
        titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
        titleBarOverlay: process.platform === "win32" ? {
            color: "rgba(0, 0, 0, 0)",
            symbolColor: "#ffffff",
            height: 40
        } : false,
        backgroundColor: "#0f172a",
        icon: isDev ? path.join(__dirname, "..", "public", "icon-192.png") : path.join(__dirname, "..", "dist", "icon-192.png"),
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            devTools: isDev,
            backgroundThrottling: false,
        },
        show: false,
    });
    mainWindow.maximize();
    if (isDev) {
        mainWindow.loadURL("http://localhost:5173");
    }
    else {
        mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
    }
    // Show only when fully ready — prevents white flash
    mainWindow.once("ready-to-show", () => {
        mainWindow?.show();
    });
    // Open external URLs in the default browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: "deny" };
    });
    mainWindow.on("close", (event) => {
        isQuitting = true;
        app.quit();
    });
    mainWindow.on("closed", () => { mainWindow = null; });
    // Notify renderer when maximize state changes
    mainWindow.on("maximize", () => mainWindow?.webContents.send("window-maximized-changed", true));
    mainWindow.on("unmaximize", () => mainWindow?.webContents.send("window-maximized-changed", false));
}
function createTray() {
    const iconPath = isDev
        ? path.join(__dirname, "..", "public", "icon-192.png")
        : path.join(__dirname, "..", "dist", "icon-192.png");
    // Resize icon for tray if needed, or just let electron handle it
    const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(trayIcon);
    const contextMenu = Menu.buildFromTemplate([
        { label: 'Show Pacific Budget', click: () => mainWindow?.show() },
        { type: 'separator' },
        { label: 'Quit', click: () => { isQuitting = true; app.quit(); } }
    ]);
    tray.setToolTip('Pacific Budget');
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
        if (mainWindow) {
            if (mainWindow.isVisible()) {
                mainWindow.focus();
            }
            else {
                mainWindow.show();
            }
        }
    });
}
// ── IPC: Window controls ─────────────────────────────────────────────
ipcMain.handle("window-minimize", () => mainWindow?.minimize());
ipcMain.handle("window-minimize-to-tray", () => mainWindow?.hide());
ipcMain.handle("window-maximize", () => {
    if (!mainWindow)
        return;
    mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
});
ipcMain.handle("window-close", () => {
    isQuitting = true;
    app.quit();
});
ipcMain.handle("window-is-maximized", () => mainWindow?.isMaximized() ?? false);
ipcMain.handle("get-app-version", () => app.getVersion());
ipcMain.handle("get-platform", () => process.platform);
// ── IPC: Auto Updater ────────────────────────────────────────────────
let autoUpdater = null;
try {
    autoUpdater = require("electron-updater").autoUpdater;
    if (autoUpdater) {
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = true;
    }
}
catch (e) {
    console.warn("Failed to load electron-updater:", e);
}
ipcMain.handle("check-for-updates", async () => {
    if (!autoUpdater)
        return { error: "Auto-updater module not available." };
    try {
        const result = await autoUpdater.checkForUpdates();
        return { updateInfo: result?.updateInfo || null };
    }
    catch (err) {
        return { error: err?.message || String(err) };
    }
});
ipcMain.handle("restart-and-install", () => {
    if (autoUpdater) {
        autoUpdater.quitAndInstall();
    }
});
// ── IPC: Local Storage (Hybrid Adapter) ──────────────────────────────
ipcMain.handle("read-data", async (event, key) => {
    try {
        const filePath = path.join(app.getPath("userData"), `${key}.json`);
        return await fs.readFile(filePath, "utf-8");
    }
    catch (err) {
        if (err.code === "ENOENT")
            return null;
        throw err;
    }
});
ipcMain.handle("write-data", async (event, key, value) => {
    const filePath = path.join(app.getPath("userData"), `${key}.json`);
    await fs.writeFile(filePath, value, "utf-8");
});
ipcMain.handle("delete-data", async (event, key) => {
    try {
        const filePath = path.join(app.getPath("userData"), `${key}.json`);
        await fs.unlink(filePath);
    }
    catch (err) {
        if (err.code !== "ENOENT")
            throw err;
    }
});
// Google Sign-In with dynamic loopback server & PKCE (safe for desktop apps, no client_secret needed)
ipcMain.handle("google-sign-in", async (event, clientId) => {
    console.log("[google-sign-in] clientId received:", clientId);
    const crypto = require("crypto");
    const http = require("http");
    function base64url(buf) {
        return buf.toString("base64")
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=/g, "");
    }
    const codeVerifier = base64url(crypto.randomBytes(32));
    const hash = crypto.createHash("sha256").update(codeVerifier).digest();
    const codeChallenge = base64url(hash);
    // Fixed port — must match the redirect_uri registered in both the auth URL and token exchange
    const FIXED_PORT = 41337;
    return new Promise((resolve, reject) => {
        const server = http.createServer(async (req, res) => {
            try {
                const urlObj = new URL(req.url || "", `http://${req.headers.host}`);
                const code = urlObj.searchParams.get("code");
                const error = urlObj.searchParams.get("error");
                if (error) {
                    res.writeHead(400, { "Content-Type": "text/html" });
                    res.end(`<h1>Authentication Failed</h1><p>${error}</p>`);
                    reject(new Error(error));
                    server.close();
                    return;
                }
                if (!code) {
                    res.writeHead(400, { "Content-Type": "text/html" });
                    res.end("<h1>Authentication Failed</h1><p>Missing authorization code.</p>");
                    reject(new Error("No code"));
                    server.close();
                    return;
                }
                // Exchange code for token
                const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
                    method: "POST",
                    headers: { "Content-Type": "application/x-www-form-urlencoded" },
                    body: new URLSearchParams({
                        client_id: clientId,
                        code: code,
                        code_verifier: codeVerifier,
                        grant_type: "authorization_code",
                        redirect_uri: `http://127.0.0.1:${FIXED_PORT}`,
                    }).toString(),
                });
                if (!tokenResponse.ok) {
                    const errorText = await tokenResponse.text();
                    res.writeHead(500, { "Content-Type": "text/html" });
                    res.end("<h1>Authentication Failed</h1><p>Failed to exchange authorization code for tokens.</p>");
                    reject(new Error(`Token exchange failed: ${errorText}`));
                    server.close();
                    return;
                }
                const tokenData = await tokenResponse.json();
                if (!tokenData.access_token) {
                    res.writeHead(500, { "Content-Type": "text/html" });
                    res.end("<h1>Authentication Failed</h1><p>No access token returned.</p>");
                    reject(new Error("No access token in response"));
                    server.close();
                    return;
                }
                res.writeHead(200, { "Content-Type": "text/html" });
                res.end("<h1>Authentication Successful!</h1><p>You can now close this window and return to Pacific Budget.</p>");
                // Return both tokens — refresh_token is only present on first consent
                resolve({ accessToken: tokenData.access_token, refreshToken: tokenData.refresh_token ?? null, expiresIn: tokenData.expires_in ?? 3600 });
                server.close();
            }
            catch (err) {
                res.writeHead(500, { "Content-Type": "text/html" });
                res.end(`<h1>Error</h1><p>${err instanceof Error ? err.message : "Internal Error"}</p>`);
                reject(err);
                server.close();
            }
        });
        server.on("error", (e) => {
            if (e.code === "EADDRINUSE") {
                reject(new Error(`Port ${FIXED_PORT} is in use. Please close any other instances of the app or services using this port.`));
                server.close();
            }
            else {
                reject(e);
            }
        });
        server.listen(FIXED_PORT, "127.0.0.1", () => {
            const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + new URLSearchParams({
                client_id: clientId,
                redirect_uri: `http://127.0.0.1:${FIXED_PORT}`,
                response_type: "code",
                scope: "https://www.googleapis.com/auth/drive.file email profile",
                code_challenge: codeChallenge,
                code_challenge_method: "S256",
                prompt: "consent",
            }).toString();
            shell.openExternal(authUrl);
        });
        const timeoutId = setTimeout(() => {
            server.close();
            reject(new Error("Authentication timed out"));
        }, 5 * 60 * 1000);
        server.on("close", () => {
            clearTimeout(timeoutId);
        });
    });
});
// Silent token refresh — no browser popup, uses the stored refresh_token (PKCE, no client_secret)
ipcMain.handle("google-refresh-token", async (_event, clientId, refreshToken) => {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: clientId,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
        }).toString(),
    });
    if (!tokenResponse.ok) {
        const err = await tokenResponse.text();
        throw new Error(`Token refresh failed: ${err}`);
    }
    const data = await tokenResponse.json();
    if (!data.access_token)
        throw new Error("No access token in refresh response");
    return { accessToken: data.access_token, expiresIn: data.expires_in ?? 3600 };
});
// ── IPC: safeStorage — OS-level encrypted string storage (Windows DPAPI / macOS Keychain) ──────
// Use this for OAuth refresh tokens and any secret that must not be in plain localStorage.
const { safeStorage } = require("electron");
ipcMain.handle("secure-read-string", (_event, key) => {
    try {
        const filePath = path.join(app.getPath("userData"), `secure_${key}.bin`);
        const buf = require("fs").existsSync(filePath)
            ? require("fs").readFileSync(filePath)
            : null;
        if (!buf)
            return null;
        if (safeStorage.isEncryptionAvailable()) {
            return safeStorage.decryptString(buf);
        }
        // Fallback: stored as plain UTF-8 (non-Windows environments without a keyring)
        return buf.toString("utf-8");
    }
    catch {
        return null;
    }
});
ipcMain.handle("secure-write-string", (_event, key, value) => {
    const filePath = path.join(app.getPath("userData"), `secure_${key}.bin`);
    const buf = safeStorage.isEncryptionAvailable()
        ? safeStorage.encryptString(value)
        : Buffer.from(value, "utf-8");
    require("fs").writeFileSync(filePath, buf);
});
ipcMain.handle("secure-delete-string", (_event, key) => {
    try {
        const filePath = path.join(app.getPath("userData"), `secure_${key}.bin`);
        if (require("fs").existsSync(filePath))
            require("fs").unlinkSync(filePath);
    }
    catch { /* ignore */ }
});
// ── webify-sync v2 LAN Host IPC ──────────────────────────────────────────
const lanSyncHost = new LanSyncHost((clientId, rawJson) => {
    mainWindow?.webContents.send("sync-v2-frame", { clientId, rawJson });
}, (peerCount) => {
    mainWindow?.webContents.send("sync-v2-peers", peerCount);
});
ipcMain.handle("sync-v2-start-host", async () => {
    return await lanSyncHost.start(8452);
});
ipcMain.handle("sync-v2-stop-host", () => {
    lanSyncHost.stop();
    return true;
});
ipcMain.handle("sync-v2-get-lan-ips", () => {
    return getPhysicalLanIps();
});
ipcMain.handle("sync-v2-send-frame", (_event, payload) => {
    if (payload.clientId) {
        lanSyncHost.sendToClient(payload.clientId, payload.rawJson);
    }
    else {
        lanSyncHost.broadcast(payload.rawJson);
    }
    return true;
});
function initAutoUpdater() {
    if (!autoUpdater)
        return;
    autoUpdater.on("update-available", (info) => {
        mainWindow?.webContents.send("update-available", info);
    });
    autoUpdater.on("download-progress", (progressInfo) => {
        mainWindow?.webContents.send("update-progress", progressInfo);
    });
    autoUpdater.on("update-downloaded", (info) => {
        mainWindow?.webContents.send("update-downloaded", info);
    });
    autoUpdater.on("error", (err) => {
        mainWindow?.webContents.send("update-error", err?.message || String(err));
    });
    if (!isDev) {
        autoUpdater.checkForUpdates().catch((err) => {
            console.warn("Auto-update check failed on launch:", err?.message || err);
        });
    }
}
app.whenReady().then(() => {
    createWindow();
    createTray();
    initAutoUpdater();
});
// Handle second instance (deep link on Windows)
app.on("second-instance", (_event, commandLine) => {
    if (mainWindow) {
        if (mainWindow.isMinimized())
            mainWindow.restore();
        mainWindow.focus();
    }
    const url = commandLine.find((arg) => arg.startsWith("pacific-budget://"));
    if (url)
        mainWindow?.webContents.send("deep-link", url);
});
// Handle deep link on macOS
app.on("open-url", (_event, url) => {
    mainWindow?.webContents.send("deep-link", url);
});
app.on("before-quit", () => {
    isQuitting = true;
    lanSyncHost.stop();
});
app.on("window-all-closed", () => {
    if (process.platform !== "darwin")
        app.quit();
});
app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0)
        createWindow();
});
