import * as React from "react";
import { isAndroidNative } from "@/lib/force-mobile-viewport";

const MOBILE_BREAKPOINT = 768;

// Android devices (including large tablets) always run the mobile layout.
const FORCE_MOBILE = typeof window !== "undefined" && isAndroidNative();

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean>(() =>
    FORCE_MOBILE || (typeof window !== "undefined" ? window.innerWidth < MOBILE_BREAKPOINT : false)
  );

  React.useEffect(() => {
    if (FORCE_MOBILE) {
      setIsMobile(true);
      return;
    }
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}
