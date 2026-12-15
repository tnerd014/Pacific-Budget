import { Capacitor } from "@capacitor/core";

/**
 * On Android we always want the phone (mobile) layout — including on large
 * tablets. The whole app's layout is driven by Tailwind `md:` breakpoints
 * (>=768px), so on a tablet the desktop shell would kick in.
 *
 * Clamping the CSS viewport width forces every breakpoint into its mobile
 * variant and the WebView scales the page up to fill the screen.
 */
const MOBILE_VIEWPORT_WIDTH = 430;
const DESKTOP_BREAKPOINT = 768;

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

function applyViewport() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;

  // screen.width is the device width in dp and is NOT affected by the
  // viewport meta tag, so reading it here can't create a feedback loop.
  const deviceWidth = window.screen?.width ?? window.innerWidth;
  const content = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover";

  if (meta.getAttribute("content") !== content) {
    meta.setAttribute("content", content);
  }
}

export function forceMobileViewport() {
  if (typeof window === "undefined" || !isAndroidNative()) return;

  applyViewport();
  window.addEventListener("orientationchange", () => {
    // Give the WebView a tick to report the new screen dimensions.
    setTimeout(applyViewport, 50);
  });
}
