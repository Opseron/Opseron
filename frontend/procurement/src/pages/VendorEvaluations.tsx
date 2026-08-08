import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface VendorEvaluation {
  id: string;
  vendorId: string;
  periodYear: number;
  periodMonth: number;
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  communicationScore: number;
  overallScore: string;
  notes: string | null;
  createdAt: string;
}

interface Vendor {
  id: string;
  name: string;
  email: string | null;
  country: string | null;
}

const _tenantId = () => (document.cookie.match(/tenantId=([^;]+)/) ?? [])[1] ?? "";

function ScoreStars({ score, max = 5 }: { score: number; max?: number }) {
  return (
    <div className="op-text-muted op-text-xs" style={{ gap: 2 }}>
      {Array.from({ length: max }).map((_, i) => (
        <svg
          key={i}
          width="14" height="14" viewBox="0 0 24 24"
          fill={i < score ? "var(--op-warning)" : "var(--op-gray-200)"}
          stroke={i < score ? "var(--op-warning)" : "#ccc"}
          strokeWidth="1"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.26 12 2" />
        </svg>
      ))}
      <span style={{ marginLeft: 4 }}>{score}/5</span>
    </div>
  );
}

function ScoreBar({ score, max = 5, color }: { score: number; max?: number; color: string }) {
  const pct = (score / max) * 100;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div className="progress-bar-track" style={{ flex: 1 }}>
        <div className="progress-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span style={{ minWidth: 24, fontSize: 12, fontWeight: 600, color }}>{score}</span>
    </div>
  );
}

function EvaluationForm({
  vendor,
  onClose,
}: {
  vendor: Vendor;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const now = new Date();
  const [form, setForm] = useState({
    periodYear: now.getFullYear(),
    periodMonth: now.getMonth() + 1,
    qualityScore: 3,
    deliveryScore: 3,
    pricingScore: 3,
    communicationScore: 3,
    notes: "",
  });
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: async () => {
      return customFetch<VendorEvaluation>(`/api/procurement/vendors/${vendor.id}/evaluations`, {
        method: "POST",
        body: JSON.stringify({
          periodYear: form.periodYear,
          periodMonth: form.periodMonth,
          qualityScore: form.qualityScore,
          deliveryScore: form.deliveryScore,
          pricingScore: form.pricingScore,
          communicationScore: form.communicationScore,
          notes: form.notes || undefined,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/vendors", vendor.id, "evaluations"] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const SCORE_FIELDS: { key: keyof typeof form; label: string; color: string }[] = [
    { key: "qualityScore",       label: "Quality",       color: "var(--op-success)" },
    { key: "deliveryScore",      label: "Delivery",      color: "var(--op-accent)" },
    { key: "pricingScore",       label: "Pricing",       color: "var(--op-chart-1)" },
    { key: "communicationScore", label: "Communication", color: "var(--op-warning)" },
  ];

  const overallPreview = (
    (form.qualityScore * 0.35 + form.deliveryScore * 0.30 + form.pricingScore * 0.20 + form.communicationScore * 0.15)
  ).toFixed(2);

  return (
    <div
      className="op-overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-card" style={{ maxWidth: "32rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "var(--op-space-4)" }}>
          <div>
            <h2>Evaluate Vendor</h2>
            <p style={{ margin: "4px 0 0", color: "var(--op-muted)", fontSize: 13 }}>{vendor.name}</p>
          </div>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: 18 }}>×</button>
        </div>

        {error && (
          <div className="op-alert op-alert--danger" style={{ margin: "0 var(--op-space-4) var(--op-space-3)" }}>
            {error}
          </div>
        )}

        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        <div className="op-form-grid op-grid--2" style={{ marginBottom: 16 }}>
          <div className="op-form-field" style={{ flex: 1 }}>
            <label className="op-form-field__label">Year</label>
            <input
              type="number"
              className="op-input"
              min={2020}
              max={2030}
              value={form.periodYear}
              onChange={e => setForm(f => ({ ...f, periodYear: parseInt(e.target.value) || f.periodYear }))}
            />
          </div>
          <div className="op-form-field" style={{ flex: 1 }}>
            <label className="op-form-field__label">Month</label>
            <select
              className="op-select"
              value={form.periodMonth}
              onChange={e => setForm(f => ({ ...f, periodMonth: parseInt(e.target.value) }))}
            >
              {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, i) => (
                <option key={i + 1} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
        </div>

        {SCORE_FIELDS.map(({ key, label, color }) => (
          <div key={key} style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <label className="op-form-field__label" style={{ margin: 0 }}>{label}</label>
              <ScoreStars score={form[key] as number} />
            </div>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={form[key] as number}
              onChange={e => setForm(f => ({ ...f, [key]: parseInt(e.target.value) }))}
              style={{ width: "100%", accentColor: color }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#aaa" }}>
              <span>Poor</span><span>Average</span><span>Excellent</span>
            </div>
          </div>
        ))}

        <div style={{ background: "var(--op-bg)", borderRadius: 6, padding: "10px 14px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Overall Score (weighted)</span>
          <span style={{ fontSize: 20, fontWeight: 700, color: Number(overallPreview) >= 4 ? "var(--op-success)" : Number(overallPreview) >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>
            {overallPreview} / 5
          </span>
        </div>

        <div className="op-form-field" style={{ marginBottom: 16 }}>
          <label className="op-form-field__label">Notes</label>
          <textarea
            className="op-input"
            rows={2}
            placeholder="Optional comments…"
            value={form.notes}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
          />
        </div>

        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => submit.mutate()}
            disabled={submit.isPending}
          >
            {submit.isPending ? "Saving…" : "Save Evaluation"}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function VendorScorecardPanel({ vendor, onClose }: { vendor: Vendor; onClose: () => void }) {
  const { data: evaluations = [], isLoading } = useQuery<VendorEvaluation[]>({
    queryKey: ["procurement-vendor-evaluations", vendor.id],
    queryFn: () => customFetch<VendorEvaluation[]>(`/api/procurement/vendors/${vendor.id}/evaluations`),
  });

  const latest = evaluations[0];
  const avgOverall = evaluations.length > 0
    ? (evaluations.reduce((s, e) => s + Number(e.overallScore), 0) / evaluations.length).toFixed(2)
    : null;

  return (
    <div
      className="op-overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-card" style={{ maxWidth: "44rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "var(--op-space-4)" }}>
          <div>
            <h2>{vendor.name} — Scorecard</h2>
            <p style={{ margin: "4px 0 0", color: "var(--op-muted)", fontSize: 13 }}>{evaluations.length} evaluation{evaluations.length !== 1 ? "s" : ""} on record</p>
          </div>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: 18 }}>×</button>
        </div>

        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        {isLoading ? (
          <div className="op-spinner" style={{ margin: "2rem auto" }} />
        ) : evaluations.length === 0 ? (
          <div className="op-empty-state">No evaluations recorded for this vendor yet.</div>
        ) : (
          <>
            {latest && (
              <div className="op-stats-grid op-grid op-grid--2" style={{ marginBottom: "1.25rem" }}>
                <div className="op-stat-card op-card op-card--pad-md" style={{ gap: "0.25rem" }}>
                  <div className="op-stat-card__label">Latest Overall Score</div>
                  <div className="op-stat-card__value" style={{ color: Number(latest.overallScore) >= 4 ? "var(--op-success)" : Number(latest.overallScore) >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>
                    {Number(latest.overallScore).toFixed(2)} <span className="op-text-muted op-text-xs" style={{ display: "inline", fontSize: 14 }}>/ 5</span>
                  </div>
                  <div className="op-text-muted op-text-xs">
                    {latest.periodYear}/{String(latest.periodMonth).padStart(2, "0")}
                  </div>
                </div>
                <div className="op-stat-card op-card op-card--pad-md" style={{ gap: "0.25rem" }}>
                  <div className="op-stat-card__label">12-Month Average</div>
                  <div className="op-stat-card__value" style={{ color: "var(--op-accent)" }}>
                    {avgOverall} <span className="op-text-muted op-text-xs" style={{ display: "inline", fontSize: 14 }}>/ 5</span>
                  </div>
                  <div className="op-text-muted op-text-xs">{evaluations.length} periods</div>
                </div>
              </div>
            )}

            {latest && (
              <div className="op-section-card" style={{ padding: "14px 16px", marginBottom: 16 }}>
                <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Latest Period Breakdown</div>
                {[
                  { label: "Quality",       score: latest.qualityScore,       color: "var(--op-success)" },
                  { label: "Delivery",      score: latest.deliveryScore,      color: "var(--op-accent)" },
                  { label: "Pricing",       score: latest.pricingScore,       color: "var(--op-chart-1)" },
                  { label: "Communication", score: latest.communicationScore, color: "var(--op-warning)" },
                ].map(({ label, score, color }) => (
                  <div key={label} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
                      <span>{label}</span>
                      <ScoreStars score={score} />
                    </div>
                    <ScoreBar score={score} color={color} />
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 14 }}>Evaluation History</div>
            <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>Period</th>
                  <th style={{ textAlign: "center" }}>Quality</th>
                  <th style={{ textAlign: "center" }}>Delivery</th>
                  <th style={{ textAlign: "center" }}>Pricing</th>
                  <th style={{ textAlign: "center" }}>Comm.</th>
                  <th style={{ textAlign: "center" }}>Overall</th>
                </tr>
              </thead>
              <tbody>
                {evaluations.map(e => (
                  <tr key={e.id}>
                    <td>{e.periodYear}/{String(e.periodMonth).padStart(2, "0")}</td>
                    <td style={{ textAlign: "center" }}>{e.qualityScore}/5</td>
                    <td style={{ textAlign: "center" }}>{e.deliveryScore}/5</td>
                    <td style={{ textAlign: "center" }}>{e.pricingScore}/5</td>
                    <td style={{ textAlign: "center" }}>{e.communicationScore}/5</td>
                    <td style={{ textAlign: "center", fontWeight: 700 }}>
                      <span className="op-badge" style={{ background: "none", color: Number(e.overallScore) >= 4 ? "var(--op-success)" : Number(e.overallScore) >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>
                        {Number(e.overallScore).toFixed(2)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}

export default function VendorEvaluations() {
  const { t: _t } = useTranslation();
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [evaluatingVendor, setEvaluatingVendor] = useState<Vendor | null>(null);
  const [search, setSearch] = useState("");

  const { data: vendorsData, isLoading } = useQuery<Vendor[]>({
    queryKey: ["vendors", "list"],
    queryFn: () => customFetch<Vendor[]>("/api/vendors"),
  });
  const vendors = Array.isArray(vendorsData) ? vendorsData : [];

  const filtered = vendors.filter(v =>
    !search.trim() || v.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Vendor Evaluations</h1>
          <p className="op-page-subtitle">Vendor scorecards with quality, delivery, and pricing ratings</p>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">Vendors</h2>
        <input
          className="op-input"
          placeholder="Search vendors…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 220 }}
        />
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : filtered.length === 0 ? (
        <div className="op-empty-state">No vendors found.</div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Vendor</th>
                <th style={{ textAlign: "left" }}>Country</th>
                <th style={{ textAlign: "center" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(vendor => (
                <tr key={vendor.id}>
                  <td>
                    <div style={{ fontWeight: 500 }}>{vendor.name}</div>
                    {vendor.email && <div style={{ fontSize: 12, color: "var(--op-muted)" }}>{vendor.email}</div>}
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>{vendor.country ?? "—"}</td>
                  <td style={{ textAlign: "center" }}>
                    <div className="op-header-actions" style={{ justifyContent: "center" }}>
                      <button
                        className="op-btn op-btn--sm op-btn--ghost"
                        onClick={() => setSelectedVendor(vendor)}
                      >
                        View Scorecard
                      </button>
                      <button
                        className="op-btn op-btn--sm op-btn--primary"
                        onClick={() => setEvaluatingVendor(vendor)}
                      >
                        + Evaluate
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedVendor && (
        <VendorScorecardPanel vendor={selectedVendor} onClose={() => setSelectedVendor(null)} />
      )}
      {evaluatingVendor && (
        <EvaluationForm vendor={evaluatingVendor} onClose={() => setEvaluatingVendor(null)} />
      )}
    </div>
  );
}
