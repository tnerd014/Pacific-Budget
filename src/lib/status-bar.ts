import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

export async function syncStatusBar(isDark: boolean, customHex?: string) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({
      style: isDark ? Style.Dark : Style.Light,
    });
    if (Capacitor.getPlatform() === "android") {
      await StatusBar.setBackgroundColor({
        color: customHex || (isDark ? "#0A0E1A" : "#FFFFFF"),
      });
    }
  } catch {
    // Ignore error if unsupported on platform
  }
}
