import React, { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { SearchResult } from "@shared/lib/searchBridge";
import { useSearch } from "../contexts/SearchProvider";

type SearchMode = "default" | "people" | "nav" | "help";

function detectMode(q: string): { mode: SearchMode; term: string } {
  if (q.startsWith("@")) return { mode: "people", term: q.slice(1).trim() };
  if (q.startsWith("/")) return { mode: "nav", term: q.slice(1).trim() };
  if (q.startsWith("?")) return { mode: "help", term: q.slice(1).trim() };
  return { mode: "default", term: q.trim() };
}

export default function SearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation("globalSearch");
  const { state: searchState, search: doContextSearch, clear: clearSearch, recentSearches } = useSearch();

  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [navResults, setNavResults] = useState<Array<{ label: string; description: string; url: string; keywords: string }>>([]);
  const [helpResults, setHelpResults] = useState<Array<{ q: string; answer: string; url?: string }>>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const NAV_IDS = [
    "home", "leads", "pipelineKanban", "opportunities", "quotations", "projects", "supportTickets",
    "knowledge", "finance", "hr", "procurement", "vendors", "crm", "marketing", "commerce", "catalog",
    "mrp", "service", "compliance", "reports", "workflows", "settings", "approvals", "notifications",
  ] as const;

  const HELP_IDS = ["createTicket", "inviteUser", "setupSla", "createWorkflow", "runPayroll", "addProduct", "createPo", "changePassword", "exportData"] as const;

  const navCatalog = useMemo(() =>
    NAV_IDS.map(id => ({
      url: t(`nav.${id}.url`),
      label: t(`nav.${id}.label`),
      description: t(`nav.${id}.description`),
      keywords: t(`nav.${id}.keywords`),
    })),
    [t]);

  const helpCatalog = useMemo(() =>
    HELP_IDS.map(id => ({
      q: t(`help.${id}.q`),
      answer: t(`help.${id}.a`),
      url: t(`help.${id}.url`),
    })),
    [t]);

  const runSearchFrom = (raw: string) => {
    const { mode, term } = detectMode(raw);
    if (term.length === 0) { clearSearch(); setNavResults([]); setHelpResults([]); return; }
    if (mode === "nav") {
      const tl = term.toLowerCase();
      setNavResults(navCatalog.filter(n =>
        n.label.toLowerCase().includes(tl) ||
        n.description.toLowerCase().includes(tl) ||
        n.keywords.toLowerCase().includes(tl)).slice(0, 10));
      setHelpResults([]);
      return;
    }
    if (mode === "help") {
      const tl = term.toLowerCase();
      setHelpResults(helpCatalog.filter(h =>
        h.q.toLowerCase().includes(tl) || h.answer.toLowerCase().includes(tl)).slice(0, 6));
      setNavResults([]);
      return;
    }
    if (term.length < 2) return;
    setNavResults([]); setHelpResults([]);
    doContextSearch({ term, mode });
  };

  React.useEffect(() => {
    const q = searchParams.get("q") ?? "";
    if (q) runSearchFrom(q);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    setSearchParams(val ? { q: val } : {}, { replace: true });
    if (timerRef.current) clearTimeout(timerRef.current);
    const { mode, term } = detectMode(val);
    if ((mode === "nav" || mode === "help") && term.length >= 1) { runSearchFrom(val); return; }
    if (term.length < 2) { clearSearch(); setNavResults([]); setHelpResults([]); return; }
    timerRef.current = setTimeout(() => runSearchFrom(val), 300);
  };

  const select = (url: string, result?: SearchResult) => {
    navigate(url, { state: result?.type === "user" ? { userProfile: result } : undefined });
  };

  const { results, error } = searchState;
  const { mode } = detectMode(query);
  const groups = groupByType(results);

  const typeLabelOf = (type: string) => t(`types.${type}`, { defaultValue: type.charAt(0).toUpperCase() + type.slice(1) });

  return (
    <div style={{ maxWidth: "48rem", margin: "0 auto", padding: "1.5rem 1.25rem 3rem" }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0 0 0.25rem" }}>{t("page.title", "Search")}</h1>
      <p style={{ margin: "0 0 1rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>
        {t("page.subtitle", "@people  /navigate  ?help  •  anything else searches your workspace")}
      </p>

      <input
        type="search"
        autoFocus
        value={query}
        onChange={handleChange}
        aria-label={t("aria.input", "Search")}
        placeholder={t("placeholder.modes", "@ for people, / to navigate, ? for help")}
        style={{
          width: "100%", height: "3rem", padding: "0 1rem", fontSize: "1rem",
          background: "var(--op-bg)", border: `2px solid ${mode === "default" ? "var(--op-accent)" : "var(--op-warning)"}`,
          borderRadius: "8px", color: "var(--op-secondary)", outline: "none",
        }}
      />

      {query.length < 2 && query && (
        <p style={{ marginTop: "1rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>
          {t("empty.minQuery", "Type at least 2 characters to search.")}
        </p>
      )}

      {recentSearches.length > 0 && !query && (
        <div style={{ marginTop: "1.5rem" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.5rem" }}>
            {t("sectionHeaders.recentSearches", "Recent searches")}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            {recentSearches.map(term => (
              <button key={term} type="button" onClick={() => { setQuery(term); runSearchFrom(term); }}
                style={{ fontSize: "0.8125rem", background: "var(--op-bg)", border: "1px solid var(--op-border)", borderRadius: "9999px", padding: "4px 12px", cursor: "pointer" }}>
                {term}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      <div style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
        {mode === "nav" && (navResults.length === 0
          ? <Empty text={t("empty.navNoMatch", { term: query.slice(1), defaultValue: 'No pages match "{{term}}"' })} />
          : <Section title={t("sectionHeaders.navigateTo", "Navigate to")}>
              {navResults.map(n => (
                <button key={n.url} type="button" onClick={() => select(n.url)}
                  style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.625rem 0.875rem", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "8px", cursor: "pointer", textAlign: "left" }}>
                  <span style={{ color: "var(--op-success)", fontWeight: 700 }}>/</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{n.label}</div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>{n.description}</div>
                  </div>
                  <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{n.url}</span>
                </button>
              ))}
            </Section>
          )}

        {mode === "help" && (helpResults.length === 0
          ? <Empty text={t("empty.noHelp", { term: query.slice(1), defaultValue: 'No help found for "{{term}}"' })} />
          : (
              <Section title={t("sectionHeaders.help", "Help")}>
                {helpResults.map((h, i) => (
                  <button key={i} type="button" onClick={() => h.url && select(h.url)}
                    style={{ display: "flex", flexDirection: "column", gap: "0.25rem", width: "100%", padding: "0.625rem 0.875rem", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "8px", cursor: h.url ? "pointer" : "default", textAlign: "left" }}>
                    <div style={{ fontWeight: 600, color: "var(--op-warning)" }}>{h.q}</div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>{h.answer}</div>
                  </button>
                ))}
              </Section>
            ))}

        {(mode === "default" || mode === "people") && (
          error
            ? <Empty text={t("errors.searchUnavailable")} />
            : results.length === 0
              ? <Empty text={t("empty.noResults", { query, defaultValue: `No results for "${query}"` })} />
              : groups.map(({ type, items }) => (
                  <Section key={type} title={typeLabelOf(type)}>
                    {items.map(r => (
                      <button key={`${r.type}-${r.id}`} type="button" onClick={() => select(r.url, r)}
                        style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.625rem 0.875rem", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "8px", cursor: "pointer", textAlign: "left" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{r.title}</div>
                          {r.subtitle && <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>{r.subtitle}</div>}
                        </div>
                        {r.status && <span style={{ fontSize: "0.6875rem", background: "var(--op-bg)", color: "var(--op-muted)", padding: "2px 8px", borderRadius: "9999px" }}>{r.status}</span>}
                      </button>
                    ))}
                  </Section>
                ))
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", padding: "0 0.25rem 0.5rem" }}>
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>{children}</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)", border: "1px dashed var(--op-border)", borderRadius: "8px", fontSize: "0.875rem" }}>{text}</div>;
}

function groupByType(results: SearchResult[]): Array<{ type: string; items: SearchResult[] }> {
  const map = new Map<string, SearchResult[]>();
  for (const r of results) {
    if (!r.type) continue;
    if (!map.has(r.type)) map.set(r.type, []);
    map.get(r.type)!.push(r);
  }
  return Array.from(map.entries()).map(([type, items]) => ({ type, items }));
}