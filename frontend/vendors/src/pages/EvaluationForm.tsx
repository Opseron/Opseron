import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { useVendor } from "../hooks";
import { FormField } from "@shared/components/forms/FormField";

const SCORE_LABELS = ["1 – Poor", "2 – Below avg", "3 – Average", "4 – Good", "5 – Excellent"];

function ScoreInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <FormField label={label}>
      <div className="op-inline op-inline--align-center op-inline--gap-sm op-inline--wrap">
        {[1, 2, 3, 4, 5].map(n => (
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
        <span className="op-text-sm op-text-muted" style={{ marginLeft: "var(--op-space-1)" }}>
          {SCORE_LABELS[value - 1]}
        </span>
      </div>
    </FormField>
  );
}

interface EvalForm {
  periodYear: number;
  periodMonth: number;
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  notes: string;
}

export default function EvaluationForm() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const now = new Date();
  const idSafe = id ?? "";

  const [form, setForm] = useState<EvalForm>({
    periodYear: now.getFullYear(),
    periodMonth: now.getMonth() + 1,
    qualityScore: 3,
    deliveryScore: 3,
    pricingScore: 3,
    notes: "",
  });

  const { data: vendor } = useVendor(idSafe);
  const vendorRec = vendor as Record<string, unknown> | undefined;

  const submit = useMutation({
    mutationFn: (data: EvalForm) =>
      api.post(`/api/vendors/${idSafe}/evaluations`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendor-evaluations", idSafe] });
      toast.success("Evaluation submitted");
      navigate(`/vendors/${idSafe}`);
    },
    onError: () => toast.error("Failed to submit evaluation"),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submit.mutate(form);
  }

  const overall = (
    form.qualityScore * 0.35 +
    form.deliveryScore * 0.30 +
    form.pricingScore * 0.35
  ).toFixed(2);

  if (!idSafe) return <div className="op-alert op-alert--danger">{t("vendorEvaluation.vendorIdMissing", "Vendor ID is missing")}</div>;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header__left">
          <h1 className="op-page-header__title">{t("vendorEvaluation.title", "Vendor Evaluation")}</h1>
          <p className="op-page-header__sub">{vendorRec ? String(vendorRec.name ?? "") : id}</p>
        </div>
        <div className="op-page-header__actions">
          <button className="op-btn op-btn--secondary" onClick={() => navigate(`/vendors/${idSafe}`)}>
            {t("vendorEvaluation.backToVendor", "Back to Vendor")}
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 640 }}>
        <div className="op-card">
          <div className="op-px-lg op-py-md op-border-b op-bg-base op-inline op-inline--align-center op-inline--gap-sm">
            <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: "var(--op-radius-sm)" }} />
            <span className="op-font-bold op-text-sm op-uppercase" style={{ letterSpacing: "0.04em" }}>{t("vendorEvaluation.scoreVendor", "Score Vendor")}</span>
          </div>

          <form onSubmit={handleSubmit} className="op-stack op-stack--gap-lg op-p-lg">
            {/* Period */}
            <div className="op-grid--2 op-gap-md">
              <FormField label={t("finance.year", "Year")}>
                <input
                  className="op-input"
                  type="number"
                  min={2020}
                  max={2100}
                  value={form.periodYear}
                  onChange={e => setForm(f => ({ ...f, periodYear: Number(e.target.value) }))}
                />
              </FormField>
              <FormField label={t("finance.month", "Month")}>
                <select
                  className="op-select"
                  value={form.periodMonth}
                  onChange={e => setForm(f => ({ ...f, periodMonth: Number(e.target.value) }))}
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {new Date(2000, i).toLocaleString("default", { month: "long" })}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            {/* Scores */}
            <ScoreInput
              label={t("vendorEvaluation.qualityFull", "Quality (product/service quality)")}
              value={form.qualityScore}
              onChange={v => setForm(f => ({ ...f, qualityScore: v }))}
            />
            <ScoreInput
              label={t("vendorEvaluation.deliveryFull", "Delivery (on-time delivery)")}
              value={form.deliveryScore}
              onChange={v => setForm(f => ({ ...f, deliveryScore: v }))}
            />
            <ScoreInput
              label={t("vendorEvaluation.pricingFull", "Price (value for money)")}
              value={form.pricingScore}
              onChange={v => setForm(f => ({ ...f, pricingScore: v }))}
            />

            {/* Notes */}
            <FormField label={t("common.notes", "Notes (optional)")}>
              <textarea
                className="op-input"
                rows={3}
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder={t("vendorEvaluation.optionalComments", "Additional comments about this vendor's performance…")}
              />
            </FormField>

            {/* Overall preview */}
            <div className="op-inline op-inline--align-center op-inline--justify-between op-p-md op-rounded-lg op-bg-base">
              <span className="op-text-sm op-text-secondary op-font-medium">{t("vendorEvaluation.calculatedOverall", "Calculated Overall Score")}</span>
              <span className="op-text-xl op-font-bold">{overall} / 5</span>
            </div>

            <div className="op-inline op-inline--justify-end op-inline--gap-sm">
              <button type="submit" className="op-btn op-btn--primary" disabled={submit.isPending} style={{ flex: 1 }}>
                {submit.isPending ? t("actions.saving", "Submitting…") : t("vendorEvaluation.submitEvaluation", "Submit Evaluation")}
              </button>
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate(`/vendors/${idSafe}`)}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}