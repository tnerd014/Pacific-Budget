import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { consumeBackHandler, shouldExitOnRootBack } from "./mobile-back-handler";

type BackHandler = () => boolean;
const handlers: BackHandler[] = [];

/**
 * Register a custom handler for Android back button.
 * If the handler returns `true`, it consumes the back action.
 * Returns an unregister function.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const idx = handlers.indexOf(handler);
    if (idx !== -1) handlers.splice(idx, 1);
  };
}

let isInitialized = false;
let lastBackPressTime = 0;

export function initAndroidBackButton() {
  if (!Capacitor.isNativePlatform() || isInitialized) return;
  isInitialized = true;

  App.addListener("backButton", ({ canGoBack }) => {
    // 1. Run custom registered handlers in reverse order (LIFO)
    if (consumeBackHandler()) return;
    for (let i = handlers.length - 1; i >= 0; i--) {
      if (handlers[i]()) {
        return;
      }
    }

    // 2. Check for Voice Transaction Widget
    const voiceCard = document.querySelector(".vw-card");
    if (voiceCard) {
      const closeBtn = voiceCard.querySelector("button[title='Cancel'], button") as HTMLButtonElement | null;
      if (closeBtn) {
        closeBtn.click();
        return;
      }
    }

    // 3. Check for open Radix Dialogs, Alert Dialogs, Sheets, or Dropdowns
    const openDialogs = document.querySelectorAll(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-radix-popper-content-wrapper]'
    );
    if (openDialogs.length > 0) {
      // Simulate Escape key to let Radix dismiss cleanly
      const escEvent = new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        keyCode: 27,
        which: 27,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(escEvent);
      return;
    }

    // 4. If router can go back and not on home, go back
    if (window.location.pathname !== "/" && window.location.pathname !== "") {
      window.history.back();
      return;
    }

    // 5. If on root route, require double back press within 2 seconds to exit
    if (shouldExitOnRootBack()) {
      App.exitApp();
    }
  });
}
