import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RelationshipGraphPanel } from "@shared/ui-kit/patterns/RelationshipGraphPanel";
import { useRelationshipRegistry } from "@shared/contexts/RelationshipRegistryContext";
import { useSearch } from "../contexts/SearchProvider";
import type { SearchResult } from "@shared/lib/searchBridge";

const SOURCE_LABELS: Record<string, string> = {
  lead: "Lead", opportunity: "Opportunity", ticket: "Ticket", project: "Project",
  crm_account: "Account", crm_contact: "Contact", quote: "Quotation",
  invoice: "Invoice", service_order: "Service Order", task: "Task",
  knowledge_article: "Article", file: "File", activity: "Activity", user: "User",
};

const FALLBACK_SOURCE_TYPES: Array<[string, string]> = [
  ["crm_account", "Account"],
  ["crm_contact", "Contact"],
  ["lead", "Lead"],
  ["opportunity", "Opportunity"],
  ["ticket", "Ticket"],
  ["project", "Project"],
  ["quote", "Quotation"],
  ["service_order", "Service Order"],
];

function TypeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const color = "currentColor";
  const paths: Record<string, React.ReactNode> = {
    lead: <path d="M12 2a5 5 0 1 1 0 10A5 5 0 0 1 12 2zm0 12c5.33 0 8 2.67 8 4v2H4v-2c0-1.33 2.67-4 8-4z" fill={color} />,
    opportunity: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={color} />,
    ticket: <path d="M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v4c1.1 0 2 .9 2 2s-.9 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2z" fill={color} />,
    project: <path d="M3 3h18v2H3V3zm0 4h12v2H3V7zm0 4h18v2H3v-2zm0 4h12v2H3v-2zm0 4h18v2H3v-2z" fill={color} />,
    crm_account: <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill={color} />,
    crm_contact: <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" fill={color} />,
    quote: <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" fill={color} />,
    invoice: <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill={color} />,
    service_order: <path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" fill={color} />,
    task: <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill={color} />,
    knowledge_article: <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" fill={color} />,
    file: <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" fill={color} />,
    activity: <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z" fill={color} />,
    user: <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" fill={color} />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      {paths[type] ?? paths["crm_account"]}
    </svg>
  );
}

interface Selection {
  type: string;
  label: string;
  id: string;
  title: string;
  subtitle?: string;
}

export default function RelationshipsExplorer() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { registeredTypes, definitions } = useRelationshipRegistry();
  const { state: searchState, search, clear } = useSearch();

  const sourceTypes = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of registeredTypes) map.set(d.sourceType, SOURCE_LABELS[d.sourceType] ?? d.sourceType);
    for (const d of definitions) map.set(d.sourceType, SOURCE_LABELS[d.sourceType] ?? d.sourceType);
    for (const [type, label] of FALLBACK_SOURCE_TYPES) map.set(type, label);
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [registeredTypes, definitions]);

  const [selectedType, setSelectedType] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const [prevSelectedType, setPrevSelectedType] = useState(selectedType);
  if (prevSelectedType !== selectedType) {
    setPrevSelectedType(selectedType);
    setSelection(null);
    setQuery("");
    setSearched(false);
  }

  useEffect(() => {
    clear();
  }, [selectedType, clear]);

  useEffect(() => {
    if (selectedType) searchRef.current?.focus();
  }, [selectedType]);

  const runSearch = (term: string) => {
    setQuery(term);
    setSearched(true);
    if (term.trim().length >= 2) search({ term, mode: "default", limit: 30 });
  };

  const results = useMemo(
    () => (selectedType ? searchState.results.filter(r => r.type === selectedType) : searchState.results),
    [searchState.results, selectedType],
  );

  const pick = (r: SearchResult) => {
    setSelection({
      type: r.type,
      label: SOURCE_LABELS[r.type] ?? r.type,
      id: r.id,
      title: r.title,
      subtitle: r.subtitle,
    });
    setQuery(r.title);
  };

  const reset = () => {
    setSelection(null);
    setQuery("");
    setSearched(false);
    clear();
    searchRef.current?.focus();
  };

  const selectBox = (type: string) => {
    if (selection && selection.type === type) {
      setSelectedType("");
      reset();
    } else {
      setSelectedType(type);
    }
  };

  const renderPicker = !selection;
  const showResults = selectedType && searched;

  return (
    <div className="op-page" style={{ padding: "1.5rem" }}>
      {/* Header */}
      <div className="op-page__header" style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center",
          background: "var(--op-accent-lt)", color: "var(--op-accent)", flexShrink: 0,
        }}>
          <TypeIcon type="opportunity" size={22} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 700, margin: 0, color: "var(--op-text)" }}>
            {t("relationshipsExplorer.title", "Relationship Graph")}
          </h1>
          <p style={{ margin: "0.125rem 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
            {t("relationshipsExplorer.subtitle", "Visualize how records connect across the entire platform — derived live from real data.")}
          </p>
        </div>
      </div>

      {/* Type chips */}
      <div style={{ marginBottom: "1.25rem" }}>
        <div style={{ fontSize: "0.6875rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.5rem" }}>
          {t("relationshipsExplorer.step1", "1 · Choose an object type")}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {sourceTypes.map(([type, label]) => {
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => selectBox(type)}
                style={{
                  display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0.875rem", borderRadius: 999,
                  border: active ? "1px solid var(--op-accent)" : "1px solid var(--op-border)",
                  background: active ? "var(--op-accent-lt)" : "var(--op-surface)",
                  color: active ? "var(--op-accent)" : "var(--op-text)",
                  cursor: "pointer", fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: active ? 700 : 500,
                  transition: "all 0.12s ease",
                }}
                onMouseEnter={e => { if (!active) { e.currentTarget.style.borderColor = "var(--op-accent)"; e.currentTarget.style.color = "var(--op-accent)"; } }}
                onMouseLeave={e => { if (!active) { e.currentTarget.style.borderColor = "var(--op-border)"; e.currentTarget.style.color = "var(--op-text)"; } }}
              >
                <span style={{ display: "flex", opacity: 0.85 }}>
                  <TypeIcon type={type} size={14} />
                </span>
                {label}
                {active && <span style={{ fontSize: "0.6875rem", opacity: 0.7 }}>x</span>}
              </button>
            );
          })}
        </div>
      </div>

      {renderPicker ? (
        <>
          {/* Search */}
          {selectedType && (
            <div style={{ marginBottom: "1rem", display: "flex", gap: "0.625rem", alignItems: "center" }}>
              <div style={{ position: "relative", flex: 1, maxWidth: "32rem" }}>
                <span style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)", pointerEvents: "none" }}>
                  <TypeIcon type="lead" size={16} />
                </span>
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={e => runSearch(e.target.value)}
                  placeholder={t("relationshipsExplorer.searchRecords", "Search {{type}} records…", { type: SOURCE_LABELS[selectedType] ?? selectedType })}
                  style={{
                    width: "100%", height: "2.5rem", padding: "0 1rem 0 2.25rem", borderRadius: 8,
                    border: "1.5px solid var(--op-border)", background: "var(--op-surface)", color: "var(--op-text)",
                    fontSize: "0.875rem", outline: "none", fontFamily: "inherit", boxSizing: "border-box",
                  }}
                />
              </div>
              <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                {t("relationshipsExplorer.step2", "2 · Pick a record")}
              </span>
            </div>
          )}

          {showResults && (
            <div style={{ marginBottom: "1rem", maxWidth: "32rem", border: "1px solid var(--op-border)", borderRadius: 12, overflow: "hidden", background: "var(--op-surface)" }}>
              <div style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-border)", fontSize: "0.6875rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                {t("relationshipsExplorer.results", "Results")}
              </div>
              {query.trim().length < 2 ? (
                <div style={{ padding: "1.25rem", color: "var(--op-muted)", fontSize: "0.8125rem", textAlign: "center" }}>
                  {t("relationshipsExplorer.minQuery", "Type at least 2 characters to search.")}
                </div>
              ) : searchState.loading ? (
                <div style={{ padding: "1.5rem", textAlign: "center" }}>
                  <div className="op-spinner op-spinner--sm" />
                </div>
              ) : results.length === 0 ? (
                <div style={{ padding: "1.25rem", color: "var(--op-muted)", fontSize: "0.8125rem", textAlign: "center" }}>
                  {searchState.error
                    ? t("relationshipsExplorer.searchUnavailable", "Search is unavailable.")
                    : t("relationshipsExplorer.noResults", { query, defaultValue: `No matches for "${query}"` })}
                </div>
              ) : (
                results.map(r => (
                  <button
                    key={`${r.type}-${r.id}`}
                    type="button"
                    onClick={() => pick(r)}
                    style={{
                      display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.625rem 1rem",
                      background: "none", border: "none", borderBottom: "1px solid var(--op-border)", cursor: "pointer",
                      textAlign: "left", fontFamily: "inherit", transition: "background 0.1s ease",
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = "var(--op-bg)"; }}
                    onMouseLeave={e => { e.currentTarget.style.background = "none"; }}
                  >
                    <div style={{
                      width: 30, height: 30, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                      background: "var(--op-accent-lt)", color: "var(--op-accent)",
                    }}>
                      <TypeIcon type={r.type} size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</div>
                      {r.subtitle && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subtitle}</div>}
                    </div>
                    <span style={{ fontSize: "0.6875rem", background: "var(--op-bg)", color: "var(--op-muted)", padding: "2px 8px", borderRadius: 999, flexShrink: 0 }}>
                      {SOURCE_LABELS[r.type] ?? r.type}
                    </span>
                    <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>→</span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Empty state */}
          {!selectedType && (
            <div style={{
              padding: "3rem 1.5rem", textAlign: "center", border: "1.5px dashed var(--op-border)",
              borderRadius: 12, background: "var(--op-surface)", color: "var(--op-muted)", fontSize: "0.875rem",
            }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.75rem", color: "var(--op-chart-6)", opacity: 0.85 }}>
                <TypeIcon type="opportunity" size={44} />
              </div>
              <div style={{ fontWeight: 600, color: "var(--op-text)", fontSize: "1rem", marginBottom: "0.25rem" }}>
                {t("relationshipsExplorer.emptyTitle", "Pick an object to start exploring")}
              </div>
              <div>
                {t("relationshipsExplorer.empty", "Choose a type above, then search for a record to visualize its connections.")}
              </div>
            </div>
          )}
        </>
      ) : (
        /* Selected record → graph view */
        <div style={{ border: "1px solid var(--op-border)", borderRadius: 12, background: "var(--op-surface)", overflow: "hidden" }}>
          {/* Selection bar */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-bg)", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.6875rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              {t("relationshipsExplorer.viewing", "Viewing")}
            </span>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: "0.5rem", padding: "0.375rem 0.75rem", borderRadius: 8,
              background: "var(--op-accent-lt)", color: "var(--op-accent)", fontWeight: 700, fontSize: "0.8125rem",
            }}>
              <span style={{ display: "flex" }}><TypeIcon type={selection.type} size={14} /></span>
              {selection.label}
            </span>
            <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--op-text)" }}>{selection.title}</span>
            {selection.subtitle && <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>— {selection.subtitle}</span>}
            <div style={{ marginLeft: "auto", display: "flex", gap: "0.5rem" }}>
              <button type="button" onClick={reset} className="op-btn op-btn--ghost op-btn--sm">
                {t("relationshipsExplorer.changeRecord", "Change record")}
              </button>
              <button
                type="button"
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => navigate(`/${selection.type}/${selection.id}`)}
              >
                {t("relationshipsExplorer.openRecord", "Open record")} →
              </button>
            </div>
          </div>

          {/* Graph */}
          <div style={{ padding: "1rem" }}>
            <RelationshipGraphPanel
              sourceType={selection.type}
              sourceId={selection.id}
              title={t("relationshipsExplorer.graphTitle", "Connections")}
              onNavigate={(targetType, targetId) => {
                if (SOURCE_LABELS[targetType]) {
                  setSelection({
                    type: targetType,
                    label: SOURCE_LABELS[targetType] ?? targetType,
                    id: targetId,
                    title: t("relationshipsExplorer.record", "{label} record", { label: SOURCE_LABELS[targetType] ?? targetType }),
                  });
                }
              }}
              linkTargets={sourceTypes.map(([type, label]) => ({ type, label }))}
            />
          </div>
        </div>
      )}
    </div>
  );
}
