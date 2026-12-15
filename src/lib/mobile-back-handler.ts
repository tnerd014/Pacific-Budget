/**
 * Unified LIFO Back-Button Stack (ported from Payroll Pro)
 * Closes topmost modal/sheet/popover first, then pops route history,
 * and requires a double-tap within 2s at root to exit on Capacitor Android.
 */
import { toast } from "sonner";

type BackHandler = () => boolean | void;

interface Entry {
  id: string;
  handler: BackHandler;
}

const stack: Entry[] = [];
let lastRootBackAt = 0;

export function registerBackHandler(id: string, handler: BackHandler): () => void {
  const idx = stack.findIndex((e) => e.id === id);
  if (idx !== -1) stack.splice(idx, 1);
  stack.push({ id, handler });
  return () => {
    const i = stack.findIndex((e) => e.id === id);
    if (i !== -1) stack.splice(i, 1);
  };
}

/**
 * Executes the topmost registered back handler.
 * Returns true if a handler consumed the back press.
 */
export function consumeBackHandler(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    const entry = stack[i];
    const consumed = entry.handler();
    if (consumed !== false) {
      return true;
    }
  }
  return false;
}

/**
 * Call when at root route with no open overlays.
 * Returns true if the app should exit (second tap within 2 seconds).
 */
export function shouldExitOnRootBack(): boolean {
  const now = Date.now();
  if (now - lastRootBackAt < 2000) {
    lastRootBackAt = 0;
    return true;
  }
  lastRootBackAt = now;
  toast("Press back again to exit", { duration: 1800 });
  return false;
}
