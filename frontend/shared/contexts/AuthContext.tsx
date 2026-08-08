import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import api, { setToken, clearAuth, getToken, getTenantId, getCsrfToken, refreshCsrfToken } from "../lib/apiClient";
import { setTenantId } from "../lib/authFetch";
import { setAuthTokenGetter, setTenantIdGetter, setCsrfTokenGetter } from "@workspace/api-client-react";
import { setLanguage } from "../src/i18n";
import { redirectToSubdomain, authUrl, decodeReturnToFully, getBaseDomain, isAuthShellReturnToRedirectLoop } from "../lib/domain";

// Wire the generated API client's fetch layer to the same in-memory token
// used by the axios instance so all hooks send a Bearer token automatically.
setAuthTokenGetter(getToken);
setTenantIdGetter(getTenantId);
// The gateway requires the double-submit CSRF token on every state-changing
// request; share the token fetched by the axios layer with the generated client.
setCsrfTokenGetter(getCsrfToken);

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  department?: string;
  tenantId: string;
  tenantName: string | null;
  permissions: string[]; // e.g. ["crm:read", "finance:write"]
  moduleRoles: Record<string, string>; // e.g. { leads: "sales_rep", presales: "sales_engineer" }
  tenants?: Array<{ id: string; name: string }>; // for multi-tenant switcher
  preferredLanguage?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, tenantSlug: string, returnTo?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ── Role → home subdomain mapping (mirrors SUBDOMAIN_ROUTE_MAP) ──────────────
const ROLE_HOME_SUBDOMAIN: Record<string, string> = {
  admin:               "app",
  manager:             "app",
  viewer:              "app",
  read_only:           "app",
  sales:               "leads",
  presales_engineer:   "leads",
  project_manager:     "projects",
  support_engineer:    "tickets",
  finance_manager:     "finance",
  hr_manager:          "hr",
  procurement_manager: "hr",
  mrp_operator:        "hr",
  compliance_officer:  "config",
  marketing_manager:   "marketing",
  developer:           "config",
  billing_admin:       "finance" };

export function getHomeSubdomain(role: string): string {
  return ROLE_HOME_SUBDOMAIN[role] ?? "app";
}

function redirectToSubdomainLocal(subdomain: string, path: string = "/"): void {
  redirectToSubdomain(subdomain, path);
}

function isAllowedRedirect(url: string): boolean {
  try {
    const base = getBaseDomain();
    const parsed = new URL(url);
    const allowedHost = parsed.hostname.endsWith("." + base) || parsed.hostname === base;
    return allowedHost && ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const publishAuthChanged = useCallback((nextUser: AuthUser | null) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("op:auth:changed", { detail: { user: nextUser } }));
  }, []);

  const hydrateUser = useCallback(async () => {
    // With server-side token injection (nginx auth_request + gateway validate),
    // we call /api/auth/validate first to get a fresh access token from the
    // rc_rt cookie (handled server-side by the gateway — no SameSite issues).
    // Then we call /api/auth/me with that token to populate user state.
    try {
      // Step 1: get a fresh access token via server-side cookie validation
      const validateRes = await api.get("/api/auth/validate");
      const freshToken: string = validateRes.data?.accessToken ?? "";
      if (freshToken) setToken(freshToken);
    } catch {
      // No valid session — stay logged out
      setLoading(false);
      return;
    }
    try {
      // Step 2: fetch user profile with the injected token
      const me = await api.get("/api/auth/me");
      // Set tenantId BEFORE setUser so the x-tenant-id header is present
      // on any queries that fire immediately when user state changes.
      setTenantId(me.data?.tenantId ?? null);
      setUser(me.data);
      publishAuthChanged(me.data);
      // Apply language preference — localStorage wins (it's the user's explicit choice).
      // Only fall back to the DB value if localStorage has nothing set yet.
      const storedLang = localStorage.getItem("i18n_language");
      if (storedLang && storedLang !== me.data?.preferredLanguage) {
        // Sync localStorage preference to auth service DB to persist across restarts
        api.patch("/api/auth/users/me/language", { preferredLanguage: storedLang }).catch(() => {});
      } else if (!storedLang && me.data?.preferredLanguage) {
        setLanguage(me.data.preferredLanguage);
      }
    } catch {
      clearAuth();
      setUser(null);
      publishAuthChanged(null);
    } finally {
      setLoading(false);
    }
  }, [publishAuthChanged]);

  useEffect(() => {
    // Run once on mount only — hydrateUser is stable (useCallback with no deps)
    void hydrateUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const refresh = () => {
      void hydrateUser();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("op:auth:refresh", refresh as EventListener);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("op:auth:refresh", refresh as EventListener);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hydrateUser]);

  const login = useCallback(async (
    email: string,
    password: string,
    tenantSlug: string,
    returnTo?: string
  ) => {
    const res = await api.post("/api/auth/login", { email, password, tenantSlug });
    const { accessToken, user: userData } = res.data;
    setToken(accessToken);
    // Login rotates the rc_rt session cookie, which invalidates the CSRF token
    // it was bound to. Re-issue a token for the new session before redirecting.
    await refreshCsrfToken();
    // Set tenantId BEFORE setUser so queries fired by user state change
    // already have the x-tenant-id header available.
    setTenantId(userData?.tenantId ?? null);
    setUser(userData);
    publishAuthChanged(userData);
    // Apply language — localStorage wins over DB value
    const storedLang = localStorage.getItem("i18n_language");
    if (!storedLang && userData?.preferredLanguage) {
      setLanguage(userData.preferredLanguage);
    }
    
    if (returnTo) {
      const decoded = decodeReturnToFully(returnTo.trim());
      if (isAllowedRedirect(decoded) && !isAuthShellReturnToRedirectLoop(decoded)) {
        window.location.replace(decoded);
        return;
      }
    }
    const homeSub = getHomeSubdomain(userData?.role ?? "");
    redirectToSubdomainLocal(homeSub, "/");
  }, [publishAuthChanged]);

  const logout = useCallback(async () => {
    try { await api.delete("/api/auth/logout"); } catch { /* ignore logout errors */ }
    clearAuth();
    setUser(null);
    setTenantId(null);
    publishAuthChanged(null);
    // rc_rt was cleared server-side; drop the now-stale CSRF token.
    void refreshCsrfToken();
    window.location.href = authUrl("/login");
  }, [publishAuthChanged]);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser: hydrateUser, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
