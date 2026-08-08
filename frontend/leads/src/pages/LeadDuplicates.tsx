import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useLeadDuplicates, useMergeLeads } from "../hooks";

// ── Types ─────────────────────────────────────────────────────────────────────
interface LeadRecord {
  id: string;
  companyName?: string;
  company?: string;
  contactName?: string;
  contactEmail?: string;
  email?: string;
  contactPhone?: string;
  phone?: string;
  jobTitle?: string;
  status?: string;
  source?: string;
  estimatedValue?: number | string | null;
  leadScore?: number | null;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

interface DuplicatePair {
  a: LeadRecord;
  b: LeadRecord;
  similarity: number;
}

// Fields shown in the side-by-side comparison
const COMPARE_FIELDS: Array<{ key: string; label: string }> = [
  { key: "companyName",   label: "Company" },
  { key: "contactName",   label: "Contact Name" },
  { key: "contactEmail",  label: "Email" },
  { key: "contactPhone",  label: "Phone" },
  { key: "jobTitle",      label: "Job Title" },
  { key: "status",        label: "Status" },
  { key: "source",        label: "Source" },
  { key: "estimatedValue",label: "Est. Value" },
  { key: "leadScore",     label: "Lead Score" },
  { key: "createdAt",     label: "Created" },
];

function getField(lead: LeadRecord, key: string): string {
  const raw = lead[key] ?? (key === "companyName" ? lead.company : key === "contactEmail" ? lead.email : key === "contactPhone" ? lead.phone : undefined);
  if (raw == null || raw === "") return "—";
  if (key === "estimatedValue") return `$${Number(raw).toLocaleString()}`;
  if (key === "createdAt" || key === "updatedAt") {
    try { return new Date(String(raw)).toLocaleDateString(); } catch { return String(raw); }
  }
  return String(raw);
}

function similarityColor(score: number): string {
  if (score >= 0.9) return "var(--op-badge-red)";
  if (score >= 0.7) return "var(--op-badge-amber)";
  return "var(--op-badge-green)";
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function DuplicatesSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      {[...Array(3)].map((_, i) => (
        <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
          <div style={{ display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
            <div className="op-skeleton" style={{ height: "1rem", width: "12rem" }} />
            <div className="op-skeleton" style={{ height: "1rem", width: "8rem" }} />
            <div className="op-skeleton" style={{ height: "1rem", width: "5rem", marginLeft: "auto" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Comparison Panel ──────────────────────────────────────────────────────────
function ComparisonPanel({
  pair,
  onMerged,
}: {
  pair: DuplicatePair;
  onMerged: () => void;
}) {
  const { a, b } = pair;
  // fieldChoices: key → "a" | "b"
  const [choices, setChoices] = useState<Record<string, "a" | "b">>(() => {
    const init: Record<string, "a" | "b"> = {};
    COMPARE_FIELDS.forEach(f => { init[f.key] = "a"; });
    return init;
  });
  const [primaryId, setPrimaryId] = useState<"a" | "b">("a");
  const mergeLeads = useMergeLeads();

  function handleMerge() {
    const fieldChoices: Record<string, string> = {};
    COMPARE_FIELDS.forEach(f => {
      const chosen = choices[f.key] === "a" ? a : b;
      const val = chosen[f.key] ?? (f.key === "companyName" ? chosen.company : f.key === "contactEmail" ? chosen.email : f.key === "contactPhone" ? chosen.phone : undefined);
      if (val != null) fieldChoices[f.key] = String(val);
    });
    const survivor = primaryId === "a" ? a : b;
    const duplicate = primaryId === "a" ? b : a;
    mergeLeads.mutate(
      { primaryId: survivor.id, duplicateId: duplicate.id, fieldChoices },
      { onSuccess: onMerged },
    );
  }

  return (
    <div className="op-section-card" style={{ marginTop: "var(--space-4)" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">Side-by-Side Comparison</span>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
          <span>Primary record:</span>
          <button
            className={`op-btn op-btn--sm ${primaryId === "a" ? "op-btn--primary" : "op-btn--secondary"}`}
            onClick={() => setPrimaryId("a")}
          >
            {getField(a, "companyName")}
          </button>
          <button
            className={`btn op-btn--sm ${primaryId === "b" ? "op-btn--primary" : "op-btn--secondary"}`}
            onClick={() => setPrimaryId("b")}
          >
            {getField(b, "companyName")}
          </button>
        </div>
      </div>
      <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
        <table className="op-table" style={{ tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: "10rem" }} />
            <col />
            <col />
            <col style={{ width: "6rem" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Field</th>
              <th>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <span>{getField(a, "companyName")}</span>
                  {primaryId === "a" && <span className="op-badge op-badge--blue" style={{ fontSize: "0.65rem" }}>Primary</span>}
                </div>
              </th>
              <th>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <span>{getField(b, "companyName")}</span>
                  {primaryId === "b" && <span className="op-badge op-badge--blue" style={{ fontSize: "0.65rem" }}>Primary</span>}
                </div>
              </th>
              <th style={{ textAlign: "center" }}>Keep</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE_FIELDS.map(f => {
              const valA = getField(a, f.key);
              const valB = getField(b, f.key);
              const differ = valA !== valB;
              return (
                <tr key={f.key} style={{ background: differ ? "var(--op-warning-bg)" : undefined }}>
                  <td style={{ fontWeight: 600, fontSize: "var(--text-xs)", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {f.label}
                  </td>
                  <td
                    style={{
                      cursor: "pointer",
                      background: choices[f.key] === "a" ? "var(--op-info-bg)" : undefined,
                      fontWeight: choices[f.key] === "a" ? 600 : 400,
                      borderLeft: choices[f.key] === "a" ? "3px solid var(--op-accent)" : "3px solid transparent",
                    }}
                    onClick={() => setChoices(p => ({ ...p, [f.key]: "a" }))}
                  >
                    {valA}
                  </td>
                  <td
                    style={{
                      cursor: "pointer",
                      background: choices[f.key] === "b" ? "var(--op-info-bg)" : undefined,
                      fontWeight: choices[f.key] === "b" ? 600 : 400,
                      borderLeft: choices[f.key] === "b" ? "3px solid var(--op-accent)" : "3px solid transparent",
                    }}
                    onClick={() => setChoices(p => ({ ...p, [f.key]: "b" }))}
                  >
                    {valB}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <div style={{ display: "flex", justifyContent: "center", gap: "var(--space-1)" }}>
                      <button
                        className={`op-btn op-btn--xs ${choices[f.key] === "a" ? "op-btn--primary" : "op-btn--ghost"}`}
                        onClick={() => setChoices(p => ({ ...p, [f.key]: "a" }))}
                        title="Keep left value"
                      >
                        ←
                      </button>
                      <button
                        className={`btn op-btn--xs ${choices[f.key] === "b" ? "op-btn--primary" : "op-btn--ghost"}`}
                        onClick={() => setChoices(p => ({ ...p, [f.key]: "b" }))}
                        title="Keep right value"
                      >
                        →
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ padding: "var(--space-4)", display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", borderTop: "1px solid var(--op-border)" }}>
        <button
          className="op-btn op-btn--primary"
          onClick={handleMerge}
          disabled={mergeLeads.isPending}
        >
          {mergeLeads.isPending ? "Merging…" : "Merge Leads"}
        </button>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function LeadDuplicates() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useLeadDuplicates();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const pairs: DuplicatePair[] = Array.isArray(data)
    ? (data as DuplicatePair[])
    : ((data as { pairs?: DuplicatePair[] } | undefined)?.pairs ?? []);

  function handleMerged() {
    setSelectedIdx(null);
  }

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginBottom: "var(--space-3)", display: "flex", gap: "var(--space-1)", alignItems: "center" }}>
        <button className="op-btn op-btn--ghost op-btn--xs" style={{ padding: 0, fontWeight: 400 }} onClick={() => navigate("/leads")}>{t("leads.title", "Leads")}</button>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>{t("leads.duplicates", "Duplicate Review")}</span>
      </nav>

      {/* Page Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("leads.duplicates", "Duplicates")}</h1>
          <p className="op-page-subtitle">
            {isLoading ? t("actions.loading", "Loading…") : `${pairs.length} ${t("leads.duplicates", "potential duplicate pair")}${pairs.length !== 1 ? "s" : ""} ${t("common.results", "detected")}`}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/leads/list")}>← {t("actions.backToList", "Back to Leads")}</button>
        </div>
      </div>

      {isLoading ? (
        <DuplicatesSkeleton />
      ) : pairs.length === 0 ? (
        /* Empty state */
        <div className="op-section-card">
          <div style={{ padding: "var(--space-16)", textAlign: "center" }}>
            <div style={{ marginBottom: "var(--space-4)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--op-success, var(--op-chart-5))" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <h3 className="op-empty-state__title">{t("table.noResults", "No duplicates found")}</h3>
            <p className="op-empty-state__description" style={{ margin: "var(--space-2) auto var(--space-5)" }}>
              {t("leads.duplicates", "Your lead database looks clean — no duplicate records were detected.")}
            </p>
            <button className="op-btn op-btn--primary" onClick={() => navigate("/leads/list")}>
              {t("actions.viewAll", "View All Leads")}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "20rem 1fr", gap: "var(--space-5)", alignItems: "start" }}>
          {/* Pairs list */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <div style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "var(--space-1)" }}>
              {t("leads.duplicates", "Duplicate Pairs")}
            </div>
            {pairs.map((pair, idx) => {
              const isSelected = selectedIdx === idx;
              const simPct = Math.round(pair.similarity * 100);
              return (
                <button
                  key={`${pair.a.id}-${pair.b.id}`}
                  onClick={() => setSelectedIdx(isSelected ? null : idx)}
                  style={{
                    textAlign: "left",
                    padding: "var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    border: `1px solid ${isSelected ? "var(--op-accent)" : "var(--op-border)"}`,
                    background: isSelected ? "var(--op-info-bg)" : "var(--op-surface)",
                    cursor: "pointer",
                    transition: "border-color 0.15s, background 0.15s",
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: "var(--text-sm)", marginBottom: "var(--space-1)" }}>
                    {getField(pair.a, "companyName")}
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginBottom: "var(--space-2)" }}>
                    vs. {getField(pair.b, "companyName")}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                    <div style={{
                      flex: 1, height: "4px", borderRadius: "var(--radius-full)",
                      background: "var(--op-gray-200)",
                      overflow: "hidden",
                    }}>
                      <div style={{
                        height: "100%",
                        width: `${simPct}%`,
                        background: similarityColor(pair.similarity),
                        borderRadius: "var(--radius-full)",
                      }} />
                    </div>
                    <span style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: similarityColor(pair.similarity), minWidth: "2.5rem", textAlign: "right" }}>
                      {simPct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Comparison panel */}
          <div>
            {selectedIdx !== null && pairs[selectedIdx] ? (
              <ComparisonPanel
                key={`${pairs[selectedIdx].a.id}-${pairs[selectedIdx].b.id}`}
                pair={pairs[selectedIdx]}
                onMerged={handleMerged}
              />
            ) : (
              <div className="op-section-card" style={{ padding: "var(--space-12)", textAlign: "center" }}>
                <div style={{ fontSize: "2rem", marginBottom: "var(--space-3)", opacity: 0.4 }}>⇄</div>
                <p style={{ color: "var(--op-muted)", fontSize: "var(--text-sm)" }}>
                  Select a duplicate pair on the left to compare and merge
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
