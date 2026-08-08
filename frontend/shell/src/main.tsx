import React from "react";
import ReactDOM from "react-dom/client";
import i18n from "@shared/src/i18n";
import { I18nextProvider } from "react-i18next";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { Toaster } from "sonner";
import App from "./App";
import { AuthProvider } from "@shared/contexts/AuthContext";
import { SubdomainProvider } from "./contexts/SubdomainContext";
import { ThemeProvider } from "@shared/contexts/ThemeContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "@shared/styles/global.css";
import "@shared/styles/components.css";
import "@shared/styles/module-nav.css";
import "@shared/styles/utilities.css";
import "@shared/styles/rtl.css";
import "./index.css";
import "@auth-fe/index.css";

// ── Widget registrations (centralized) ───────────────────────────────────────
import "./lib/registerAllWidgets";

// ── PWA / service worker (disabled — see registerSW.ts) ───────────────────────
import { registerSW } from "./registerSW";
registerSW();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 } } });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <SubdomainProvider>
          <BrowserRouter>
            <QueryClientProvider client={queryClient}>
              <AuthProvider>
                <ErrorBoundary>
                  <App />
                  <Toaster position="top-right" richColors />
                </ErrorBoundary>
              </AuthProvider>
              {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
            </QueryClientProvider>
          </BrowserRouter>
        </SubdomainProvider>
      </ThemeProvider>
    </I18nextProvider>
  </React.StrictMode>
);
