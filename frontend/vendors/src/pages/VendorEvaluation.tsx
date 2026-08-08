import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid, Legend,
} from "recharts";
import api from "@shared/lib/apiClient";
import { useVendor } from "../hooks";
import { FormField } from "@shared/components/forms/FormField";

interface Evaluation {
  id: string;
  periodYear: number;
  periodMonth: number;
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  communicationScore: number;
  overallScore: string;
  notes?: string;
}

interface ScorecardPoint {
  period: string;
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  communicationScore: number;
  overallScore: number;
}

const SCORE_LABELS = ["1 – Poor", "2 – Below avg", "3 – Average", "4 – Good", "5 – Excellent"];

function ScoreInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <FormField label={label}>
      <div className="op-inline op-inline--align-center op-inline--gap-sm op-inline--wrap">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${label} score ${n}`}
            className={`op-w-9 op-h-9 op-rounded-full op-border-2 op-font-semibold op-text-sm op-transition-colors ${value === n ? "op-bg-accent op-border-accent op-text-inverse" : "op-bg-transparent op-border-border op-text-secondary"}`}
          >
            {n}
          </button>
        ))}
        <span className="op-text-sm op-text-muted">{SCORE_LABELS[value - 1]}</span>
      </div>
    </FormField>
  );
}

export default function VendorEvaluation() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const now = new Date();
  const idSafe = id ?? "";

  const [form, setForm] = useState({
    periodYear: now.getFullYear(),
    periodMonth: now.getMonth() + 1,
    qualityScore: 3,
    deliveryScore: 3,
    pricingScore: 3,
    communicationScore: 3,
    notes: "",
  });

  const { data: vendor, isLoading: vendorLoading } = useVendor(idSafe);
  const vendorRec = vendor as Record<string, unknown> | undefined;

  const { data: evaluations = [] } = useQuery<Evaluation[]>({
    queryKey: ["vendor-evaluations", idSafe],
    queryFn: () => api.get(`/api/procurement/vendors/${idSafe}/evaluations`).then((r) => r.data),
    enabled: !!idSafe,
  });

  const { data: scorecard } = useQuery<{ vendorId: string; trend: ScorecardPoint[] }>({
    queryKey: ["vendor-scorecard", idSafe],
    queryFn: () => api.get(`/api/procurement/vendors/${idSafe}/evaluations/scorecard`).then((r) => r.data),
    enabled: !!idSafe,
  });

  const submitEval = useMutation({
    mutationFn: (data: typeof form) =>
      api.post(`/api/procurement/vendors/${idSafe}/evaluations`, data).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendor-evaluations", idSafe] });
      qc.invalidateQueries({ queryKey: ["vendor-scorecard", idSafe] });
      toast.success("Evaluation saved");
    },
    onError: () => toast.error("Failed to save evaluation"),
  });

  if (!idSafe) return <div className="op-alert op-alert--info">{t("vendors.selectVendor", "Select a vendor to view evaluations")}</div>;

  if (vendorLoading) return <div className="op-spinner op-spinner--lg" style={{ margin: "4rem auto", display: "block" }} />;

  // Latest scores for radar chart
  const latestEval = evaluations[0];
  const radarData = latestEval
    ? [
        { subject: "Quality", score: latestEval.qualityScore },
        { subject: "Delivery", score: latestEval.deliveryScore },
        { subject: "Pricing", score: latestEval.pricingScore },
        { subject: "Communication", score: latestEval.communicationScore },
      ]
    : [];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitEval.mutate(form);
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header__left">
          <h1 className="op-page-header__title">{t("vendorEvaluation.title", "Vendor Evaluation")}</h1>
          <p className="op-page-header__sub">{vendorRec ? String(vendorRec.name ?? "") : id}</p>
        </div>
        {idSafe && (
        <div className="op-page-header__actions">
          <button className="op-btn op-btn--secondary" onClick={() => navigate(`/vendors/${idSafe}`)}>{t("vendorEvaluation.backToVendor", "Back to Vendor")}</button>
        </div>
        )}
      </div>

      <div className="op-grid--2 op-gap-lg">
        {/* Evaluation form */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">{t("vendorEvaluation.submitEvaluation", "Submit Evaluation")}</span></div>
          <div className="op-section-card__body">
            <form onSubmit={handleSubmit} className="op-stack op-stack--gap-lg">
              <div className="op-grid--2 op-gap-md">
                <FormField label={t("finance.year", "Year")}>
                  <input
                    className="op-input" type="number" min={2020} max={2100}
                    value={form.periodYear}
                    onChange={(e) => setForm((p) => ({ ...p, periodYear: Number(e.target.value) }))}
                  />
                </FormField>
                <FormField label={t("finance.month", "Month")}>
                  <select
                    className="op-select"
                    value={form.periodMonth}
                    onChange={(e) => setForm((p) => ({ ...p, periodMonth: Number(e.target.value) }))}
                  >
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {new Date(2000, i).toLocaleString("default", { month: "long" })}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <ScoreInput label={t("vendorEvaluation.quality", "Quality")} value={form.qualityScore} onChange={(v) => setForm((p) => ({ ...p, qualityScore: v }))} />
              <ScoreInput label={t("vendorEvaluation.delivery", "Delivery")} value={form.deliveryScore} onChange={(v) => setForm((p) => ({ ...p, deliveryScore: v }))} />
              <ScoreInput label={t("vendorEvaluation.pricing", "Pricing")} value={form.pricingScore} onChange={(v) => setForm((p) => ({ ...p, pricingScore: v }))} />
              <ScoreInput label={t("vendorEvaluation.communication", "Communication")} value={form.communicationScore} onChange={(v) => setForm((p) => ({ ...p, communicationScore: v }))} />
              <FormField label={t("common.notes", "Notes")}>
                <textarea
                  className="op-input" rows={3} value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder={t("vendorEvaluation.optionalComments", "Optional comments about this vendor's performance…")}
                />
              </FormField>
              <button type="submit" className="op-btn op-btn--primary" disabled={submitEval.isPending}>
                {submitEval.isPending ? t("actions.saving", "Saving…") : t("vendorEvaluation.saveEvaluation", "Save Evaluation")}
              </button>
            </form>
          </div>
        </div>

        {/* Radar chart of latest scores */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">{t("vendorEvaluation.latestScores", "Latest Scores")}</span></div>
          <div className="op-section-card__body">
            {radarData.length === 0 ? (
              <p className="op-text-sm op-text-muted">{t("vendorEvaluation.noEvaluationsYet", "No evaluations yet")}</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="subject" />
                  <PolarRadiusAxis domain={[0, 5]} tickCount={6} />
                  <Radar name="Score" dataKey="score" stroke="var(--op-accent)" fill="var(--op-accent)" fillOpacity={0.3} />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* 12-month trend */}
      {scorecard && scorecard.trend.length > 0 && (
        <div className="op-section-card op-mt-lg">
          <div className="op-section-card__header"><span className="op-section-card__title">{t("vendorEvaluation.performanceTrend", "Performance Trend")}</span></div>
          <div className="op-section-card__body">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={scorecard.trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 5]} tickCount={6} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="qualityScore" name="Quality" stroke="var(--op-chart-1)" dot={false} />
                <Line type="monotone" dataKey="deliveryScore" name="Delivery" stroke="var(--op-success)" dot={false} />
                <Line type="monotone" dataKey="pricingScore" name="Pricing" stroke="var(--op-warning)" dot={false} />
                <Line type="monotone" dataKey="communicationScore" name="Communication" stroke="var(--op-chart-6)" dot={false} />
                <Line type="monotone" dataKey="overallScore" name="Overall" stroke="var(--op-accent)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Evaluation history */}
      {evaluations.length > 0 && (
        <div className="op-section-card op-mt-lg">
          <div className="op-section-card__header"><span className="op-section-card__title">{t("vendorEvaluation.evaluationHistory", "Evaluation History")}</span></div>
          <div className="op-section-card__body" style={{ padding: 0 }}>
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    {[t("vendorEvaluation.period", "Period"), t("vendorEvaluation.quality", "Quality"), t("vendorEvaluation.delivery", "Delivery"), t("vendorEvaluation.pricing", "Pricing"), t("vendorEvaluation.communication", "Communication"), t("vendorEvaluation.overall", "Overall")].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {evaluations.map((ev) => (
                    <tr key={ev.id}>
                      <td>{ev.periodYear}-{String(ev.periodMonth).padStart(2, "0")}</td>
                      <td><span className="op-font-semibold" style={{ color: ev.qualityScore >= 4 ? "var(--op-success)" : ev.qualityScore >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>{ev.qualityScore}/5</span></td>
                      <td><span className="op-font-semibold" style={{ color: ev.deliveryScore >= 4 ? "var(--op-success)" : ev.deliveryScore >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>{ev.deliveryScore}/5</span></td>
                      <td><span className="op-font-semibold" style={{ color: ev.pricingScore >= 4 ? "var(--op-success)" : ev.pricingScore >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>{ev.pricingScore}/5</span></td>
                      <td><span className="op-font-bold" style={{ color: parseFloat(ev.overallScore) >= 4 ? "var(--op-success)" : parseFloat(ev.overallScore) >= 3 ? "var(--op-warning)" : "var(--op-danger)" }}>{parseFloat(ev.overallScore).toFixed(2)}</span></td>
                      <td className="op-text-sm op-text-muted op-truncate" style={{ maxWidth: 200 }}>{ev.notes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}