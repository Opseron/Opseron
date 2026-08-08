import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useVendor } from "../../hooks";

const TIER_BADGE: Record<string, string> = {
  platinum:   "op-badge--purple",
  gold:       "op-badge--warning",
  silver:     "op-badge--neutral",
  authorized: "op-badge--primary",
};

export default function VendorOverview() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: vendor, isLoading } = useVendor(id!);

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;
  if (!vendor) return <div className="op-alert op-alert--danger">{t("vendors.notFound", "Vendor not found")}</div>;

  const v = vendor as Record<string, unknown>;
  const tier = String(v["tier"] ?? "authorized");
  const tierBadge = TIER_BADGE[tier] ?? TIER_BADGE.authorized;

  const fieldLabels: Record<string, string> = {
    Name: t("vendors.vendorName", "Name"),
    Category: t("common.category", "Category"),
    Tier: t("vendors.partnerTier", "Tier"),
    Website: t("common.website", "Website"),
    Status: t("common.status", "Status"),
    Country: t("common.country", "Country"),
    Currency: t("common.currency", "Currency"),
    "Payment Terms": t("vendors.paymentTerms", "Payment Terms"),
  };
  const fields: [string, string][] = [
    ["Name",     String(v["name"] ?? "—")],
    ["Category", String(v["category"] ?? "—")],
    ["Tier",     tier],
    ["Website",  String(v["website"] ?? "—")],
    ["Status",   String(v["status"] ?? "active")],
    ["Country",  String(v["country"] ?? "—")],
    ["Currency", String(v["currency"] ?? "—")],
    ["Payment Terms", String(v["paymentTerms"] ?? "—")],
  ];

  return (
    <div className="op-stack op-stack--gap-lg">
      <div className="op-grid--2 op-gap-lg">
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("vendors.vendorDetails", "Vendor Details")}</h3></div>
          <div className="op-section-card__body">
            {fields.map(([label, value]) => (
              <div key={label} className="op-inline op-inline--justify-between op-py-sm op-border-b op-last:op-border-0">
                <span className="op-text-sm op-text-muted">{fieldLabels[label] ?? label}</span>
                <span className="op-font-medium op-text-sm">
                  {label === "Tier" ? (
                    <span className={`op-badge ${tierBadge}`}>{value}</span>
                  ) : value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("common.quickActions", "Quick Actions")}</h3></div>
          <div className="op-section-card__body op-stack op-stack--gap-sm">
            <button className="op-btn op-btn--primary op-w-full" onClick={() => navigate(`/vendors/list/${id}/evaluations`)}>
              + {t("vendors.newEvaluation", "New Evaluation")}
            </button>
            <button className="op-btn op-btn--secondary op-w-full" onClick={() => navigate(`/vendors/rfq`)}>
              {t("vendors.createRfq", "Create RFQ")}
            </button>
          </div>
        </div>
      </div>

      {Boolean(v["notes"]) && (
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("common.notes", "Notes")}</h3></div>
          <div className="op-section-card__body">
            <p className="op-whitespace-pre-wrap op-text-sm" style={{ lineHeight: 1.7 }}>{String(v["notes"])}</p>
          </div>
        </div>
      )}
    </div>
  );
}