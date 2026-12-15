"use strict";
/* eslint-disable @typescript-eslint/no-require-imports */
// @ts-ignore — electron types resolved at build time via tsconfig.electron.json
const { contextBridge, ipcRenderer } = require("electron");
const os = require("os");
contextBridge.exposeInMainWorld("electronAPI", {
    isElectron: true,
    getHostname: () => {
        try {
            return os.hostname();
        }
        catch {
            return null;
        }
    },
    // Window controls
    minimize: () => ipcRenderer.invoke("window-minimize"),
    minimizeToTray: () => ipcRenderer.invoke("window-minimize-to-tray"),
    maximize: () => ipcRenderer.invoke("window-maximize"),
    close: () => ipcRenderer.invoke("window-close"),
    isMaximized: () => ipcRenderer.invoke("window-is-maximized"),
    // App info
    getAppVersion: () => ipcRenderer.invoke("get-app-version"),
    getPlatform: () => ipcRenderer.invoke("get-platform"),
    setTheme: (theme) => ipcRenderer.send("theme-changed", theme),
    // Data storage
    readData: (key) => ipcRenderer.invoke("read-data", key),
    writeData: (key, value) => ipcRenderer.invoke("write-data", key, value),
    deleteData: (key) => ipcRenderer.invoke("delete-data", key),
    // Google sign in (PKCE, no client_secret required)
    googleSignIn: (clientId) => ipcRenderer.invoke("google-sign-in", clientId),
    googleRefreshToken: (clientId, refreshToken) => ipcRenderer.invoke("google-refresh-token", clientId, refreshToken),
    // Secure OS-level encrypted storage (safeStorage DPAPI/Keychain)
    secureReadString: (key) => ipcRenderer.invoke("secure-read-string", key),
    secureWriteString: (key, value) => ipcRenderer.invoke("secure-write-string", key, value),
    secureDeleteString: (key) => ipcRenderer.invoke("secure-delete-string", key),
    // Events from main → renderer (returns cleanup function)
    onMaximizeChange: (cb) => {
        const handler = (_event, val) => cb(val);
        ipcRenderer.on("window-maximized-changed", handler);
        return () => ipcRenderer.removeListener("window-maximized-changed", handler);
    },
    onDeepLink: (cb) => {
        const handler = (_event, url) => cb(url);
        ipcRenderer.on("deep-link", handler);
        return () => ipcRenderer.removeListener("deep-link", handler);
    },
    // Auto Updater
    checkForUpdates: () => ipcRenderer.invoke("check-for-updates"),
    restartAndInstall: () => ipcRenderer.invoke("restart-and-install"),
    onUpdateAvailable: (cb) => {
        const handler = (_event, info) => cb(info);
        ipcRenderer.on("update-available", handler);
        return () => ipcRenderer.removeListener("update-available", handler);
    },
    onUpdateProgress: (cb) => {
        const handler = (_event, progress) => cb(progress);
        ipcRenderer.on("update-progress", handler);
        return () => ipcRenderer.removeListener("update-progress", handler);
    },
    onUpdateDownloaded: (cb) => {
        const handler = (_event, info) => cb(info);
        ipcRenderer.on("update-downloaded", handler);
        return () => ipcRenderer.removeListener("update-downloaded", handler);
    },
    onUpdateError: (cb) => {
        const handler = (_event, err) => cb(err);
        ipcRenderer.on("update-error", handler);
        return () => ipcRenderer.removeListener("update-error", handler);
    },
    // webify-sync v2 LAN Host Bridge
    startLanSyncHost: () => ipcRenderer.invoke("sync-v2-start-host"),
    stopLanSyncHost: () => ipcRenderer.invoke("sync-v2-stop-host"),
    getLanSyncIps: () => ipcRenderer.invoke("sync-v2-get-lan-ips"),
    sendLanSyncFrame: (payload) => ipcRenderer.invoke("sync-v2-send-frame", payload),
    onLanSyncFrame: (cb) => {
        const handler = (_event, data) => cb(data);
        ipcRenderer.on("sync-v2-frame", handler);
        return () => ipcRenderer.removeListener("sync-v2-frame", handler);
    },
    onLanSyncPeers: (cb) => {
        const handler = (_event, count) => cb(count);
        ipcRenderer.on("sync-v2-peers", handler);
        return () => ipcRenderer.removeListener("sync-v2-peers", handler);
    },
});
