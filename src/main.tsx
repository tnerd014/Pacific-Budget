import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";
import { forceMobileViewport } from "./lib/force-mobile-viewport";

// Android (incl. tablets) always uses the mobile layout.
forceMobileViewport();

const router = getRouter();

// Mount React immediately so the app is fully ready in the background
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);

