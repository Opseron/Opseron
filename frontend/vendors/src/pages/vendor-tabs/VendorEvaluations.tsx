import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface Evaluation {
  id: string;
  periodYear: number;
  periodMonth: number;
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  communicationScore?: number;
  overallScore: string;
  notes?: string;
}

const SCORE_BADGE = (s: number) =>
  s >= 4 ? "op-badge--success" : s >= 3 ? "op-badge--warning" : "op-badge--danger";

export default function VendorEvaluations() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: evaluations = [], isLoading } = useQuery<Evaluation[]>({
    queryKey: ["vendor-evaluations", id],
    queryFn: () => api.get(`/api/vendors/${id}/evaluations`).then(r => r.data),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
        <h3 className="op-section-card__title op-m-0">{t("vendorEvaluation.evaluationHistory", "Evaluation History")}</h3>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => navigate(`/vendors/list/${id}/evaluate`)}>
          + {t("vendors.newEvaluation", "New Evaluation")}
        </button>
      </div>
      {evaluations.length === 0 ? (
        <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
          {t("vendorEvaluation.noEvaluationsYet", "No evaluations yet. Click \"New Evaluation\" to score this vendor.")}
        </div>
      ) : (
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  {[t("vendorEvaluation.period", "Period"), t("vendorEvaluation.quality", "Quality"), t("vendorEvaluation.delivery", "Delivery"), t("vendorEvaluation.price", "Price"), t("vendorEvaluation.overall", "Overall"), t("common.notes", "Notes")].map(col => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {evaluations.map(ev => (
                  <tr key={ev.id}>
                    <td className="op-font-medium op-text-sm">
                      {ev.periodYear}-{String(ev.periodMonth).padStart(2, "0")}
                    </td>
                    <td>
                      <span className={`op-badge ${SCORE_BADGE(ev.qualityScore)}`}>{ev.qualityScore}/5</span>
                    </td>
                    <td>
                      <span className={`op-badge ${SCORE_BADGE(ev.deliveryScore)}`}>{ev.deliveryScore}/5</span>
                    </td>
                    <td>
                      <span className={`op-badge ${SCORE_BADGE(ev.pricingScore)}`}>{ev.pricingScore}/5</span>
                    </td>
                    <td>
                      <span className={`op-badge op-badge--accent op-font-bold`}>{parseFloat(ev.overallScore).toFixed(2)}</span>
                    </td>
                    <td className="op-text-sm op-text-muted op-truncate" style={{ maxWidth: 200 }}>
                      {ev.notes ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}