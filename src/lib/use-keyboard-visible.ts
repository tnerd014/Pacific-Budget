import { useState, useEffect } from "react";

export function useKeyboardVisible(): boolean {
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let focusOutTimer: ReturnType<typeof setTimeout> | null = null;

    const checkKeyboard = () => {
      if (window.visualViewport) {
        const heightDiff = window.innerHeight - window.visualViewport.height;
        setIsKeyboardVisible(heightDiff > 150);
        return;
      }

      const active = document.activeElement;
      const isInputFocused =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);

      setIsKeyboardVisible(isInputFocused);
    };

    const handleFocusOut = () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      focusOutTimer = setTimeout(checkKeyboard, 100);
    };

    const vv = window.visualViewport;
    if (vv) vv.addEventListener("resize", checkKeyboard);
    window.addEventListener("resize", checkKeyboard);
    window.addEventListener("focusin", checkKeyboard);
    window.addEventListener("focusout", handleFocusOut);

    return () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      if (vv) vv.removeEventListener("resize", checkKeyboard);
      window.removeEventListener("resize", checkKeyboard);
      window.removeEventListener("focusin", checkKeyboard);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  return isKeyboardVisible;
}
