import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

import { reportLovableError } from "../lib/lovable-error-reporting";
import { registerPwa } from "../lib/pwa";
import { AppShell } from "../components/budget/AppShell";
import { useWorkspaces } from "../lib/workspace-store";
import { initAndroidBackButton } from "../lib/android-back-button";
import { applyAppTheme } from "../lib/app-themes";
import { useBudget } from "../lib/budget-store";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

import { AppLock } from "../components/budget/AppLock";

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const theme = useBudget((s) => s.theme);
  const colorTheme = useBudget((s) => s.colorTheme);

  useEffect(() => {
    // Signal native Android bridge that React is mounted and ready
    try {
      const bridge = (window as unknown as { AndroidShareBridge?: { notifyAppReady?: () => void } }).AndroidShareBridge;
      if (bridge && typeof bridge.notifyAppReady === "function") {
        bridge.notifyAppReady();
      }
    } catch {}

    initAndroidBackButton();
    registerPwa();
    if (Capacitor.isNativePlatform()) {
      void import("../lib/billing").then(({ initializeBilling, checkProStatus }) =>
        initializeBilling().then(async () => {
          const result = await checkProStatus();
          if (result.isPro) {
            useWorkspaces.getState().setIsPro(true, result.licenseKey);
          }
        })
      );
    }

    // Verify stored Pro License Key offline on app startup (lazy-loaded only when needed)
    const { proLicenseKey, isPro, setIsPro } = useWorkspaces.getState();
    if (proLicenseKey && !isPro) {
      void import("../lib/crypto-verify").then(({ verifyProLicense }) =>
        verifyProLicense(proLicenseKey).then((isValid) => {
          if (isValid) {
            setIsPro(true, proLicenseKey);
          }
        })
      );
    }

    const processSharePayload = (payload: unknown) => {
      if (!payload) return;
      try {
        sessionStorage.setItem("pending-share-intent", typeof payload === "string" ? payload : JSON.stringify(payload));
      } catch (error) {
        console.error("Failed to persist share intent", error);
      }

      router
        .navigate({ to: "/transactions", replace: false })
        .catch((error) => console.error("Failed to navigate after share intent", error))
        .finally(() => {
          window.dispatchEvent(new CustomEvent("android-share-intent-ready"));
        });
    };

    // Cold-start check: Query native Android bridge if available
    const checkNativePendingShare = () => {
      try {
        const bridge = (window as unknown as { AndroidShareBridge?: { getPendingShare?: () => string | null } })
          .AndroidShareBridge;
        if (bridge && typeof bridge.getPendingShare === "function") {
          const raw = bridge.getPendingShare();
          if (raw && raw.trim()) {
            processSharePayload(raw);
          }
        }
      } catch (err) {
        console.error("Error reading pending Android share bridge:", err);
      }
    };

    checkNativePendingShare();
    const timer = setTimeout(checkNativePendingShare, 350);

    // Warm-start listener: Triggered when app is already in memory
    const handleShareIntent = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail) {
        processSharePayload(detail);
      }
    };

    window.addEventListener("android-share-intent", handleShareIntent as EventListener);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("android-share-intent", handleShareIntent as EventListener);
    };
  }, [router]);

  // Unified theme + OS dark-mode listener (single source of truth)
  useEffect(() => {
    const apply = (isDark: boolean) => {
      document.documentElement.classList.toggle("dark", isDark);
      applyAppTheme(colorTheme, isDark);
      if (typeof window !== "undefined" && (window as any).electronAPI?.setTheme) {
        (window as any).electronAPI.setTheme(isDark ? "dark" : "light");
      }
    };

    if (theme === "dark") {
      apply(true);
      return;
    }
    if (theme === "light") {
      apply(false);
      return;
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme, colorTheme]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppLock>
        <AppShell>
          <div className="h-full w-full flex flex-col flex-1 min-h-0">
            <Outlet />
          </div>
        </AppShell>
      </AppLock>
    </QueryClientProvider>
  );
}
