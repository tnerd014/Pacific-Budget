package com.pacificbudget.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {

    private static final String TAG = "MainActivity";
    private static final String SHARE_PREFS = "share_intent";
    private static final String PENDING_SHARE_KEY = "pending_share";
    private boolean isAppReady = false;
    private volatile boolean isApkDownloadRunning = false;
    private volatile boolean cancelApkDownloadRequested = false;
    private volatile String pendingInstallApkPath = null;
    private volatile String lastDownloadedApkPath = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerBridgeInterface();
        handleSendIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        registerBridgeInterface();
        resumePendingApkInstallIfAllowed();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleSendIntent(intent);
    }

    private void registerBridgeInterface() {
        runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.addJavascriptInterface(new ShareBridgeInterface(), "AndroidShareBridge");
                    webView.addJavascriptInterface(new AndroidUpdaterInterface(), "AndroidUpdater");
                }
            } catch (Exception e) {
                Log.e(TAG, "Failed to register AndroidShareBridge", e);
            }
        });
    }

    public class ShareBridgeInterface {
        @JavascriptInterface
        public String getPendingShare() {
            try {
                SharedPreferences prefs = getSharedPreferences(SHARE_PREFS, MODE_PRIVATE);
                String pending = prefs.getString(PENDING_SHARE_KEY, null);
                if (pending != null) {
                    prefs.edit().remove(PENDING_SHARE_KEY).apply();
                }
                return pending;
            } catch (Exception e) {
                Log.e(TAG, "Failed to get pending share", e);
                return null;
            }
        }

        @JavascriptInterface
        public void clearPendingShare() {
            try {
                getSharedPreferences(SHARE_PREFS, MODE_PRIVATE).edit().remove(PENDING_SHARE_KEY).apply();
            } catch (Exception e) {
                Log.e(TAG, "Failed to clear pending share", e);
            }
        }

        @JavascriptInterface
        public void notifyAppReady() {
            runOnUiThread(() -> {
                isAppReady = true;
            });
        }
    }

    private void handleSendIntent(Intent intent) {
        if (intent == null) return;

        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        String type = intent.getType();
        if (type == null) {
            return;
        }

        try {
            JSONObject payload = new JSONObject();
            payload.put("action", action);
            payload.put("type", type);
            payload.put("text", intent.getStringExtra(Intent.EXTRA_TEXT));
            payload.put("subject", intent.getStringExtra(Intent.EXTRA_SUBJECT));

            JSONArray files = new JSONArray();
            if (Intent.ACTION_SEND.equals(action)) {
                Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (uri != null) {
                    files.put(buildFilePayload(uri, type));
                }
            } else {
                ArrayList<Uri> streamUris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (streamUris != null) {
                    for (Uri uri : streamUris) {
                        if (uri != null) {
                            files.put(buildFilePayload(uri, type));
                        }
                    }
                }
            }

            payload.put("files", files);
            String payloadString = payload.toString();
            getSharedPreferences(SHARE_PREFS, MODE_PRIVATE)
                .edit()
                .putString(PENDING_SHARE_KEY, payloadString)
                .apply();
            dispatchSharePayload(payloadString);
        } catch (Exception e) {
            Log.e(TAG, "Failed to process share intent", e);
        }
    }

    private JSONObject buildFilePayload(Uri uri, String mimeType) throws Exception {
        JSONObject file = new JSONObject();
        file.put("uri", uri.toString());
        file.put("mimeType", mimeType);
        file.put("name", queryDisplayName(uri));
        file.put("data", readUriAsBase64(uri));
        return file;
    }

    private String readUriAsBase64(Uri uri) throws Exception {
        try (InputStream inputStream = getContentResolver().openInputStream(uri)) {
            if (inputStream == null) {
                return "";
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] data = new byte[8192];
            int read;
            while ((read = inputStream.read(data, 0, data.length)) != -1) {
                buffer.write(data, 0, read);
            }
            return Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
        }
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) {
                    return cursor.getString(index);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to resolve shared file name", e);
        }
        return "shared-file";
    }

    private void dispatchSharePayload(String payload) {
        runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    return;
                }
                String base64Payload = Base64.encodeToString(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8), Base64.NO_WRAP);
                String script = "try { var raw = decodeURIComponent(escape(atob('" + base64Payload + "'))); var p = JSON.parse(raw); window.dispatchEvent(new CustomEvent('android-share-intent', { detail: p })); } catch(e) { console.error('Error dispatching share intent:', e); }";
                webView.evaluateJavascript(script, null);
            } catch (Exception e) {
                Log.e(TAG, "Failed to dispatch share payload to the webview", e);
            }
        });
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle pluginHandle = getBridge().getPlugin("SocialLogin");
            if (pluginHandle != null) {
                ((SocialLoginPlugin) pluginHandle.getInstance()).handleGoogleLoginIntent(requestCode, data);
            }
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}

    // ── Native In-App APK Downloader & Installer (ported from Payroll Pro) ──
    public class AndroidUpdaterInterface {
        @JavascriptInterface
        public String getVersion() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                return info.versionName != null ? info.versionName : "2.0.0";
            } catch (Exception e) {
                return "2.0.0";
            }
        }

        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null || url.trim().isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    Log.e(TAG, "openUrl failed", e);
                }
            });
        }

        @JavascriptInterface
        public void cancelDownload() {
            cancelApkDownloadRequested = true;
        }

        @JavascriptInterface
        public void installDownloadedApk() {
            if (lastDownloadedApkPath != null) {
                File apk = new File(lastDownloadedApkPath);
                if (apk.exists()) {
                    installApkFile(apk);
                }
            }
        }

        @JavascriptInterface
        public void downloadAndInstall(String downloadUrl, String latestVersion, String releaseUrl) {
            if (isApkDownloadRunning || downloadUrl == null || downloadUrl.trim().isEmpty()) return;
            isApkDownloadRunning = true;
            cancelApkDownloadRequested = false;

            new Thread(() -> {
                File partFile = null;
                try {
                    File updatesDir = new File(getCacheDir(), "updates");
                    if (!updatesDir.exists()) updatesDir.mkdirs();
                    File[] oldFiles = updatesDir.listFiles();
                    if (oldFiles != null) {
                        for (File f : oldFiles) {
                            try { f.delete(); } catch (Exception ignored) {}
                        }
                    }

                    String safeVer = (latestVersion != null && !latestVersion.isEmpty())
                            ? latestVersion.replaceAll("[^0-9A-Za-z._-]", "")
                            : "latest";
                    partFile = new File(updatesDir, "PacificBudget-" + safeVer + ".apk.part");
                    File finalFile = new File(updatesDir, "PacificBudget-" + safeVer + ".apk");

                    emitUpdateState("downloading", latestVersion, releaseUrl, downloadUrl, "", 0, 0, 0, 0,
                            "Connecting to GitHub Releases...", false);

                    HttpURLConnection conn = openWithRedirects(downloadUrl, 10);
                    long totalBytes = conn.getContentLengthLong();
                    long downloaded = 0;
                    long startedAt = System.currentTimeMillis();
                    long lastEmitAt = 0;
                    int lastPct = -1;

                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(partFile)) {
                        byte[] buf = new byte[16384];
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            if (cancelApkDownloadRequested) {
                                partFile.delete();
                                emitUpdateState("idle", latestVersion, releaseUrl, downloadUrl, "", 0, 0, 0, 0, "", false);
                                return;
                            }
                            out.write(buf, 0, read);
                            downloaded += read;

                            long now = System.currentTimeMillis();
                            int pct = totalBytes > 0 ? (int) Math.min(99, (downloaded * 100L) / totalBytes) : 0;
                            if (now - lastEmitAt >= 180 || pct != lastPct) {
                                double elapsedSec = Math.max(0.25, (now - startedAt) / 1000.0);
                                double speed = downloaded / elapsedSec;
                                emitUpdateState("downloading", latestVersion, releaseUrl, downloadUrl, "",
                                        pct, downloaded, totalBytes, (long) speed,
                                        "Downloading Pacific Budget v" + safeVer + "...", false);
                                lastEmitAt = now;
                                lastPct = pct;
                            }
                        }
                        out.flush();
                    } finally {
                        conn.disconnect();
                    }

                    if (totalBytes > 0 && downloaded != totalBytes) {
                        throw new Exception("Download incomplete (" + downloaded + "/" + totalBytes + " bytes)");
                    }

                    // Validate ZIP/APK magic header (PK\x03\x04)
                    byte[] magic = new byte[4];
                    try (FileInputStream fis = new FileInputStream(partFile)) {
                        if (fis.read(magic) != 4 || magic[0] != 0x50 || magic[1] != 0x4B || magic[2] != 0x03 || magic[3] != 0x04) {
                            throw new Exception("Downloaded file is not a valid Android APK package.");
                        }
                    }

                    if (finalFile.exists()) finalFile.delete();
                    if (!partFile.renameTo(finalFile)) {
                        throw new Exception("Could not finalize downloaded APK file.");
                    }

                    lastDownloadedApkPath = finalFile.getAbsolutePath();
                    emitUpdateState("downloaded", latestVersion, releaseUrl, downloadUrl, lastDownloadedApkPath,
                            100, downloaded, totalBytes, 0,
                            "Update v" + safeVer + " downloaded. Tap Install Update to apply.", true);
                    installApkFile(finalFile);
                } catch (Exception e) {
                    if (partFile != null && partFile.exists()) partFile.delete();
                    Log.e(TAG, "Android APK update failed", e);
                    emitUpdateState("error", latestVersion, releaseUrl, downloadUrl, "", 0, 0, 0, 0,
                            e.getMessage() != null ? e.getMessage() : "Download failed", false);
                } finally {
                    isApkDownloadRunning = false;
                }
            }).start();
        }
    }

    private HttpURLConnection openWithRedirects(String urlStr, int maxHops) throws Exception {
        String current = urlStr;
        for (int hop = 0; hop < maxHops; hop++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "Pacific-Budget-Android-Updater");
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) throw new Exception("Redirect missing Location header");
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            if (code < 200 || code >= 300) {
                conn.disconnect();
                throw new Exception("HTTP " + code + " while downloading update");
            }
            return conn;
        }
        throw new Exception("Too many HTTP redirects");
    }

    private void installApkFile(File apkFile) {
        runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                    pendingInstallApkPath = apkFile.getAbsolutePath();
                    emitUpdateState("downloaded", "", "", "", pendingInstallApkPath, 100, 0, 0, 0,
                            "Allow 'Install unknown apps' for Pacific Budget, then return to auto-install.", true);
                    Intent settingsIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName()));
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(settingsIntent);
                    return;
                }

                Uri contentUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apkFile);
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(installIntent);
            } catch (Exception e) {
                Log.e(TAG, "Failed to launch APK installer", e);
            }
        });
    }

    private void resumePendingApkInstallIfAllowed() {
        if (pendingInstallApkPath == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            return;
        }
        File apk = new File(pendingInstallApkPath);
        pendingInstallApkPath = null;
        if (apk.exists()) {
            installApkFile(apk);
        }
    }

    private void emitUpdateState(
            String status, String latestVersion, String releaseUrl, String downloadUrl, String downloadPath,
            int percent, long downloadedBytes, long totalBytes, long speedBytesPerSec, String message, boolean restartRequired) {
        runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) return;
                JSONObject obj = new JSONObject();
                obj.put("status", status);
                obj.put("version", "");
                obj.put("latestVersion", latestVersion != null ? latestVersion : "");
                obj.put("releaseUrl", releaseUrl != null ? releaseUrl : "");
                obj.put("downloadUrl", downloadUrl != null ? downloadUrl : "");
                obj.put("downloadPath", downloadPath != null ? downloadPath : "");
                obj.put("downloadPercent", percent);
                obj.put("downloadedBytes", downloadedBytes);
                obj.put("totalBytes", totalBytes);
                obj.put("speedBytesPerSec", speedBytesPerSec);
                obj.put("message", message != null ? message : "");
                obj.put("restartRequired", restartRequired);
                String b64 = Base64.encodeToString(obj.toString().getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                String js = "try{var d=JSON.parse(decodeURIComponent(escape(atob('" + b64 + "'))));window.dispatchEvent(new CustomEvent('android-app-update-state',{detail:d}));}catch(e){}";
                webView.evaluateJavascript(js, null);
            } catch (Exception e) {
                Log.e(TAG, "emitUpdateState failed", e);
            }
        });
    }
}
