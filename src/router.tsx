import { QueryClient } from "@tanstack/react-query";
import { createRouter, createHashHistory } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const isElectron = typeof window !== "undefined" && !!(window as any).electronAPI?.isElectron;

  const router = createRouter({
    routeTree,
    history: isElectron ? createHashHistory() : undefined,
    context: { queryClient },
    scrollRestoration: true,
    // Preload route chunks as soon as their <Link> enters the viewport.
    // On mobile there is no hover, so without this the JS chunk for the
    // target route only starts downloading on tap — the source of the
    // "lag" between tapping a bottom-nav item and the page appearing.
    // "viewport" makes every bottom-nav link prefetch its chunk on mount,
    // so navigations feel instantaneous.
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    // Cached prefetch stays fresh for 60s so we don't refetch on every tap.
    defaultPreloadStaleTime: 60_000,
    // Don't flash a "pending" state for fast transitions.
    defaultPendingMs: 1500,
    defaultPendingMinMs: 0,
  });

  return router;
};
