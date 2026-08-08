import React, { createContext, useContext, useMemo } from "react";

/**
 * Subdomain → allowed route prefixes.
 *
 * Each key is the exact subdomain (the part before .localhost).
 * Each value is the list of top-level path prefixes that are accessible
 * on that subdomain — derived directly from the nav group hrefs in App.tsx.
 *
 * `null` means "no restriction" (app.localhost / plain localhost).
 * `[]`   means "no app routes" (auth / onboarding — public pages only).
 *
 * Subdomain   Nav group       Primary slug    Sub-slugs also included
 * ─────────────────────────────────────────────────────────────────────
 * leads       Sales           /leads          /quotations  /presales
 * crm         CRM             /crm
 * marketing   Marketing       /marketing      /commerce
 * vendors     Vendors         /vendors
 * projects    Projects        /projects
 * tickets     Support         /tickets        /knowledge
 * service     Service         /service
 * finance     Finance         /finance        /commerce
 * hr          Operations      /hr             /procurement /catalog /mrp
 * reports     Reports         /reports
 * config      Admin           /config         /developer   /compliance
 */
export const SUBDOMAIN_ROUTE_MAP: Record<string, string[] | null> = {
  app:         null,
  auth:        [],
  onboarding:  [],
  leads:       ["/leads", "/leads/opportunities", "/quotations", "/presales", "/opportunities", "/reports", "/developer"],
  crm:         ["/crm", "/reports", "/leads", "/leads/opportunities", "/developer"],
  marketing:   ["/marketing", "/commerce", "/reports", "/developer"],
  vendors:     ["/vendors", "/contracts", "/reports", "/developer"],
  projects:    ["/projects", "/reports", "/developer"],
  tickets:     ["/tickets", "/knowledge", "/reports", "/developer"],
  service:     ["/service", "/reports", "/developer"],
  finance:     ["/finance", "/commerce", "/reports", "/developer"],
  hr:          ["/hr", "/procurement", "/catalog", "/mrp", "/reports", "/developer"],
  reports:     ["/reports", "/developer"],
  config:      ["/config", "/developer", "/compliance", "/approvals"] };

/**
 * Subdomain → the module keys it exposes (used to filter nav items).
 * Must stay in sync with SUBDOMAIN_ROUTE_MAP above.
 */
export const SUBDOMAIN_MODULE_MAP: Record<string, string[] | null> = {
  app:         null,
  auth:        [],
  onboarding:  [],
  leads:       ["leads", "presales", "quotations"],
  crm:         ["crm"],
  marketing:   ["marketing", "commerce"],
  vendors:     ["procurement"],          // vendors nav group uses module "procurement"
  projects:    ["projects"],
  tickets:     ["tickets", "knowledge"],
  service:     ["service"],
  finance:     ["finance", "commerce"],
  hr:          ["hr", "procurement", "mrp", "catalog"],
  reports:     [],                       // reports has no module guard
  config:      ["developer", "compliance"], // config/admin has no module guard but developer/compliance do
};

/** Human-readable label for each subdomain */
export const SUBDOMAIN_LABELS: Record<string, string> = {
  app:         "Opseron",
  auth:        "Sign In",
  onboarding:  "Get Started",
  leads:       "Sales",
  crm:         "CRM",
  marketing:   "Marketing",
  vendors:     "Vendors",
  projects:    "Projects",
  tickets:     "Support",
  service:     "Service",
  finance:     "Finance",
  hr:          "Operations",
  reports:     "Reports",
  config:      "Admin" };

/** Subdomains that only serve public (unauthenticated) pages — no AppLayout */
export const PUBLIC_ONLY_SUBDOMAINS = new Set(["auth"]);

/** Subdomains that redirect root "/" to a specific path */
export const SUBDOMAIN_DEFAULT_PATH: Record<string, string> = {
  auth:        "/login",
  onboarding:  "/onboarding",
  leads:       "/leads",
  crm:         "/crm",
  marketing:   "/marketing",
  vendors:     "/vendors",
  projects:    "/projects",
  tickets:     "/tickets",
  service:     "/service",
  finance:     "/finance",
  hr:          "/hr",
  reports:     "/reports",
  config:      "/config" };

interface SubdomainContextValue {
  /** e.g. "leads", "crm", "auth" — null when on plain localhost */
  subdomain: string | null;
  /** Module keys allowed on this subdomain, or null = all */
  allowedModules: string[] | null;
  /** Route prefixes allowed on this subdomain, or null = all */
  allowedRoutes: string[] | null;
  /** Human-readable label for this subdomain */
  label: string;
  /** True when this subdomain only serves public (unauthenticated) pages */
  isPublicOnly: boolean;
  /** Default path to redirect to on this subdomain, if any */
  defaultPath: string | null;
}

const SubdomainContext = createContext<SubdomainContextValue>({
  subdomain: null,
  allowedModules: null,
  allowedRoutes: null,
  label: "Opseron",
  isPublicOnly: false,
  defaultPath: null });

function detectSubdomain(): string | null {
  const hostname = window.location.hostname; // e.g. "leads.localhost" or "localhost"
  const parts = hostname.split(".");
  if (parts.length >= 2) {
    const sub = parts[0];
    if (sub && sub !== "localhost" && sub !== "www") return sub;
  }
  return null;
}

export function SubdomainProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<SubdomainContextValue>(() => {
    const subdomain = detectSubdomain();
    const key = subdomain ?? "app";
    const allowedModules = SUBDOMAIN_MODULE_MAP[key] ?? null;
    const allowedRoutes = SUBDOMAIN_ROUTE_MAP[key] ?? null;
    const label = SUBDOMAIN_LABELS[key] ?? "Opseron";
    const isPublicOnly = PUBLIC_ONLY_SUBDOMAINS.has(key);
    const defaultPath = SUBDOMAIN_DEFAULT_PATH[key] ?? null;
    return { subdomain, allowedModules, allowedRoutes, label, isPublicOnly, defaultPath };
  }, []);

  return (
    <SubdomainContext.Provider value={value}>
      {children}
    </SubdomainContext.Provider>
  );
}

export function useSubdomain() {
  return useContext(SubdomainContext);
}
