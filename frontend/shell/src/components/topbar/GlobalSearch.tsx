import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { AuthUser } from "@shared/contexts/AuthContext";
import type { SearchResult } from "@shared/lib/searchBridge";
import { useSearch } from "../../contexts/SearchProvider";

// ── Design tokens ─────────────────────────────────────────────────────────────
const C = {
  white:  "var(--op-white)",
  border: "var(--op-border)",
  bg:     "var(--op-bg)",
  muted:  "var(--op-muted)" };

export interface GlobalSearchProps {
  user: AuthUser;
}

// ── Helpers ───────────────────────────────────────────────────────────────────



/** Returns initials from a name string. */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

/** Avatar circle for user results. */
function UserAvatar({ result }: { result: SearchResult }) {
  const initials = result.firstName && result.lastName
    ? (result.firstName[0] + result.lastName[0]).toUpperCase()
    : getInitials(result.title);
  return (
    <div style={{
      width: "2rem", height: "2rem", borderRadius: "50%", flexShrink: 0,
      background: result.avatarUrl ? "transparent" : "var(--op-accent)",
      display: "flex", alignItems: "center", justifyContent: "center",
      overflow: "hidden" }}>
      {result.avatarUrl
        ? <img src={result.avatarUrl} alt={result.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <span style={{ color: "#fff", fontSize: "0.6875rem", fontWeight: 700 }}>{initials}</span>
      }
    </div>
  );
}

/** Renders a user profile result card with avatar, name, role, department, email. */
function UserResultCard({ r, onSelect, C }: { r: SearchResult; onSelect: (url: string, result?: SearchResult) => void; C: Record<string, string> }) {
  return (
    <button
      key={`${r.type}-${r.id}`}
      type="button"
      role="option"
      aria-selected={false}
      onClick={() => onSelect(r.url, r)}
      style={{
        display: "flex", alignItems: "center", gap: "0.75rem",
        width: "100%", padding: "0.625rem 0.875rem",
        background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "var(--op-brand-dk)" }}
      onMouseEnter={e => (e.currentTarget.style.background = C.bg)}
      onMouseLeave={e => (e.currentTarget.style.background = "none")}
      data-testid={`search-result-${r.type}-${r.id}`}
    >
      <UserAvatar result={r} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: "0.8125rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {r.title}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "2px", flexWrap: "wrap" }}>
          {r.email && (
            <span style={{ fontSize: "0.6875rem", color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.email}
            </span>
          )}
          {r.department && (
            <span style={{ fontSize: "0.6875rem", color: C.muted }}>· {r.department}</span>
          )}
        </div>
      </div>
      {r.role && (
        <span style={{
          fontSize: "0.65rem", background: "var(--op-accent-lt)", color: "var(--op-accent)",
          padding: "2px 7px", borderRadius: "10px", flexShrink: 0, fontWeight: 600 }}>
          {r.role}
        </span>
      )}
    </button>
  );
}

/** Groups an array of results by their `type` field, preserving insertion order. */
function groupByType(results: SearchResult[]): Array<{ type: string; items: SearchResult[] }> {
  const map = new Map<string, SearchResult[]>();
  for (const r of results) {
    if (!r.type) continue;
    if (!map.has(r.type)) map.set(r.type, []);
    map.get(r.type)!.push(r);
  }
  return Array.from(map.entries()).map(([type, items]) => ({ type, items }));
}

// ── Search mode detection ─────────────────────────────────────────────────────
type SearchMode = "default" | "people" | "nav" | "help";

function detectMode(q: string): { mode: SearchMode; term: string } {
  if (q.startsWith("@")) return { mode: "people", term: q.slice(1).trim() };
  if (q.startsWith("/")) return { mode: "nav", term: q.slice(1).trim() };
  if (q.startsWith("?")) return { mode: "help", term: q.slice(1).trim() };
  return { mode: "default", term: q.trim() };
}

// Keys must match frontend/shared/locales/<lang>/globalSearch.json (see scripts/write-globalSearch-locales.mjs).
const NAV_IDS = [
  "home", "leads", "pipelineKanban", "opportunities", "quotations", "quoteTemplates", "expiringQuotes",
  "projects", "supportTickets", "ticketList", "sla", "knowledge", "finance", "accountsPayable", "accountsReceivable",
  "budgets", "hr", "employees", "recruitment", "leave", "payroll", "performance", "procurement", "purchaseOrders",
  "vendors", "rfq", "inventory", "crm", "crmAccounts", "crmContacts", "marketing", "campaigns", "commerce", "catalog",
  "mrp", "workOrders", "service", "compliance", "reports", "workflows", "settings", "profileSettings", "teamSettings",
  "notificationSettings", "securitySettings", "integrations", "billing", "modules", "approvals", "notifications",
  "developerTools",
] as const;

const HELP_IDS = [
  "createTicket", "inviteUser", "setupSla", "createWorkflow", "runPayroll", "addProduct", "createPo", "changePassword", "exportData",
] as const;

/**
 * GlobalSearch — smart search with prefix modes:
 *   @query  → search people/users
 *   /query  → navigate to a page/section
 *   ?query  → help / how-to
 *   query   → full-text search across all entities
 */
type NavRow = { label: string; description: string; url: string; keywords: string };
type HelpRow = { q: string; answer: string; url?: string };

export function GlobalSearch({ user: _user }: GlobalSearchProps) {
  const navigate = useNavigate();
  const { t } = useTranslation("globalSearch");
  const { t: tTop } = useTranslation("topbar");
  const { state: searchState, search: doContextSearch, clear: clearSearch, recentSearches } = useSearch();

  const [query, setQuery]     = useState("");
  const [navResults, setNavResults] = useState<NavRow[]>([]);
  const [helpResults, setHelpResults] = useState<HelpRow[]>([]);
  const [open, setOpen]       = useState(false);
  const [focused, setFocused] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef     = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navCatalog = useMemo((): NavRow[] =>
    NAV_IDS.map(id => ({
      url: t(`nav.${id}.url`),
      label: t(`nav.${id}.label`),
      description: t(`nav.${id}.description`),
      keywords: t(`nav.${id}.keywords`) })),
  [t]);

  const helpCatalog = useMemo((): HelpRow[] =>
    HELP_IDS.map(id => ({
      q: t(`help.${id}.q`),
      answer: t(`help.${id}.a`),
      url: t(`help.${id}.url`) })),
  [t]);

  const getTypeLabel = useCallback(
    (entityType: string) => {
      if (!entityType) return "";
      const first = entityType.charAt(0).toUpperCase();
      const rest = entityType.slice(1);
      return t(`types.${entityType}`, { defaultValue: first + rest });
    },
    [t],
  );

  const results = searchState.results;
  const loading = searchState.loading;
  const error = searchState.error;

  const doSearch = useCallback(async (q: string) => {
    const { mode: searchMode, term } = detectMode(q);
    if (term.length < 1) { clearSearch(); setOpen(false); return; }

    if (searchMode === "nav") {
      const termLower = term.toLowerCase();
      setNavResults(navCatalog.filter(n =>
        n.label.toLowerCase().includes(termLower) ||
        n.description.toLowerCase().includes(termLower) ||
        n.keywords.toLowerCase().includes(termLower),
      ).slice(0, 10));
      setHelpResults([]); setOpen(true); return;
    }
    if (searchMode === "help") {
      const termLower = term.toLowerCase();
      setHelpResults(helpCatalog.filter(h =>
        h.q.toLowerCase().includes(termLower) || h.answer.toLowerCase().includes(termLower),
      ).slice(0, 6));
      setNavResults([]); setOpen(true); return;
    }
    if (term.length < 2) { setOpen(false); return; }
    setNavResults([]); setHelpResults([]); setOpen(true);
    doContextSearch({ term: searchMode === "people" ? term : term, mode: searchMode });
  }, [navCatalog, helpCatalog, clearSearch, doContextSearch]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (timerRef.current) clearTimeout(timerRef.current);
    const { mode, term } = detectMode(val);
    if ((mode === "nav" || mode === "help") && term.length >= 1) { doSearch(val); return; }
    if (term.length < 2) { clearSearch(); setNavResults([]); setHelpResults([]); setOpen(false); return; }
    timerRef.current = setTimeout(() => doSearch(val), 300);
  };

  useEffect(() => {
    const h = (e: MouseEvent) => { if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handleSelect = (url: string, result?: SearchResult) => {
    // Pass user data via navigation state so UserProfile can show it immediately
    const state = result?.type === "user" ? { userProfile: result } : undefined;
    navigate(url, { state });
    setOpen(false); setQuery(""); clearSearch(); setNavResults([]); setHelpResults([]);
  };

  const handleRecentSelect = (term: string) => {
    setQuery(term);
    setOpen(true);
    doSearch(term);
  };

  const groups = groupByType(results);
  const { mode } = detectMode(query);

  return (
    <div ref={containerRef} style={{ flex: "0 1 28rem", minWidth: "8rem", position: "relative", margin: "0 auto" }} data-testid="global-search" data-tour="global-search">
      <div style={{ position: "relative" }}>
        {(mode === "people" || mode === "nav" || mode === "help") && (
          <span style={{ position: "absolute", left: "0.625rem", top: "50%", transform: "translateY(-50%)", fontSize: "0.75rem", fontWeight: 700, color: "#fff", background: mode === "people" ? "var(--op-accent)" : mode === "nav" ? "var(--op-success)" : "var(--op-warning)", padding: "1px 5px", borderRadius: 4, pointerEvents: "none", zIndex: 1 }}>
            {mode === "people" ? "@" : mode === "nav" ? "/" : "?"}
          </span>
        )}
        <input
          type="search" placeholder={focused && !query ? t("placeholder.modes") : tTop("search")}
          value={query} onChange={handleChange}
          onFocus={() => { setFocused(true); if (query.length >= 1) setOpen(true); }}
          onBlur={() => setFocused(false)}
          aria-label={t("aria.input")} aria-expanded={open} aria-haspopup="listbox" autoComplete="off"
          style={{
            width: "100%", height: "2rem",
            padding: mode !== "default" ? "0 0.875rem 0 1.75rem" : "0 0.875rem",
            background: "var(--op-bg)",
            border: `1px solid ${focused ? "var(--op-accent)" : "var(--op-border)"}`,
            borderRadius: "9999px", fontSize: "0.8125rem", color: "var(--op-secondary)", outline: "none", transition: "all 0.2s" }}
        />
        {loading && <span style={{ position: "absolute", right: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)", fontSize: "0.75rem" }}>…</span>}
      </div>

      {/* Hint bar when focused and empty */}
      {focused && !query && (
        <div style={{ position: "absolute", top: "calc(100% + 0.5rem)", left: 0, right: 0, background: "#fff", border: `1px solid ${C.border}`, borderRadius: "4px", boxShadow: "0 8px 16px rgba(0,0,0,0.15)", zIndex: 1000, padding: "0.75rem 1rem" }}>
          {recentSearches.length > 0 && (
            <>
              <div style={{ fontSize: "0.6875rem", color: C.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.5rem" }}>
                {t("sectionHeaders.recentSearches", { defaultValue: "Recent searches" })}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", marginBottom: "0.75rem" }}>
                {recentSearches.map(term => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => handleRecentSelect(term)}
                    onMouseEnter={e => (e.currentTarget.style.background = C.bg)}
                    onMouseLeave={e => (e.currentTarget.style.background = "none")}
                    style={{
                      fontSize: "0.75rem", color: "var(--op-secondary)", background: "none",
                      border: `1px solid ${C.border}`, borderRadius: "9999px", padding: "2px 10px",
                      cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </>
          )}
          <div style={{ fontSize: "0.75rem", color: C.muted, display: "flex", flexDirection: "column", gap: "0.375rem" }}>
            <div><span style={{ fontWeight: 700, color: "var(--op-accent)" }}>{t("hintLines.peopleExample")}</span> {t("hintLines.peopleRest")}</div>
            <div><span style={{ fontWeight: 700, color: "var(--op-success)" }}>{t("hintLines.navExample")}</span> {t("hintLines.navRest")}</div>
            <div><span style={{ fontWeight: 700, color: "var(--op-warning)" }}>{t("hintLines.helpExample")}</span> {t("hintLines.helpRest")}</div>
            <div style={{ color: "#aaa", marginTop: 2 }}>{t("hintLines.orType")}</div>
          </div>
        </div>
      )}

      {open && query.length >= 1 && (
        <div role="listbox" aria-label={t("aria.results")} style={{ position: "absolute", top: "calc(100% + 0.5rem)", left: 0, right: 0, background: "#fff", border: `1px solid ${C.border}`, borderRadius: "4px", boxShadow: "0 8px 16px rgba(0,0,0,0.15)", zIndex: 1000, maxHeight: "70vh", overflowY: "auto" }}>

          {/* Nav mode */}
          {mode === "nav" && (navResults.length === 0
            ? <div style={{ padding: "1rem", textAlign: "center", color: C.muted, fontSize: "0.8125rem" }}>{t("empty.navNoMatch", { term: query.slice(1) })}</div>
            : <>
                <div style={{ padding: "0.375rem 0.875rem 0.25rem", fontSize: "0.6875rem", color: C.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", background: C.bg, borderBottom: `1px solid ${C.border}` }}>{t("sectionHeaders.navigateTo")}</div>
                {navResults.map(n => (
                  <button key={n.url} type="button" onClick={() => handleSelect(n.url)}
                    style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.5rem 0.875rem", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
                    onMouseEnter={e => (e.currentTarget.style.background = C.bg)} onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                    <span style={{ fontSize: "0.75rem", color: "var(--op-success)", fontWeight: 700, width: "1rem", flexShrink: 0 }}>/</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: "0.8125rem", fontWeight: 500 }}>{n.label}</div>
                      <div style={{ fontSize: "0.75rem", color: C.muted }}>{n.description}</div>
                    </div>
                    <span style={{ fontSize: "0.7rem", color: C.muted, flexShrink: 0 }}>{n.url}</span>
                  </button>
                ))}
              </>
          )}

          {/* Help mode */}
          {mode === "help" && (helpResults.length === 0
            ? <div style={{ padding: "1rem", textAlign: "center", color: C.muted, fontSize: "0.8125rem" }}>{t("empty.noHelp", { term: query.slice(1) })}</div>
            : <>
                <div style={{ padding: "0.375rem 0.875rem 0.25rem", fontSize: "0.6875rem", color: C.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", background: C.bg, borderBottom: `1px solid ${C.border}` }}>{t("sectionHeaders.help")}</div>
                {helpResults.map((h, i) => (
                  <button key={i} type="button" onClick={() => h.url && handleSelect(h.url)}
                    style={{ display: "flex", flexDirection: "column", gap: "0.25rem", width: "100%", padding: "0.625rem 0.875rem", background: "none", border: "none", cursor: h.url ? "pointer" : "default", textAlign: "left" }}
                    onMouseEnter={e => { if (h.url) e.currentTarget.style.background = C.bg; }} onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                    <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-warning)" }}>{h.q}</div>
                    <div style={{ fontSize: "0.75rem", color: C.muted }}>{h.answer}</div>
                  </button>
                ))}
              </>
          )}

          {/* Default / people — API results */}
          {(mode === "default" || mode === "people") && (
            error ? <div style={{ padding: "1rem", textAlign: "center", color: C.muted, fontSize: "0.8125rem" }}>{t("errors.searchUnavailable")}</div>
            : results.length === 0 ? <div style={{ padding: "1rem", textAlign: "center", color: C.muted, fontSize: "0.8125rem" }}>{t("empty.noResults", { query })}</div>
            : groups.map(({ type, items }) => (
                <div key={type} role="group" aria-label={getTypeLabel(type)}>
                  <div style={{ padding: "0.375rem 0.875rem 0.25rem", fontSize: "0.6875rem", color: C.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", background: C.bg, borderBottom: `1px solid ${C.border}` }}>{getTypeLabel(type)}</div>
                  {items.map(r => r.type === "user"
                    ? <UserResultCard key={`${r.type}-${r.id}`} r={r} onSelect={handleSelect} C={C} />
                    : <button key={`${r.type}-${r.id}`} type="button" role="option" aria-selected={false} onClick={() => handleSelect(r.url)}
                        style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.5rem 0.875rem", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "var(--op-brand-dk)" }}
                        onMouseEnter={e => (e.currentTarget.style.background = C.bg)} onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 500, fontSize: "0.8125rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</div>
                          {r.subtitle && <div style={{ fontSize: "0.75rem", color: C.muted }}>{r.subtitle}</div>}
                        </div>
                        {r.status && <span style={{ fontSize: "0.65rem", background: C.bg, color: C.muted, padding: "2px 6px", borderRadius: "10px", flexShrink: 0 }}>{r.status}</span>}
                      </button>
                  )}
                </div>
              ))
          )}
        </div>
      )}
    </div>
  );
}

export default GlobalSearch;
