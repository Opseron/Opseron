import React from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RecordDetailShell } from "@shared/components";
import { useVendor } from "../hooks";

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  active:    "green",
  inactive:  "gray",
  suspended: "red",
  pending:   "yellow",
};

export default function VendorDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";

  const { data: vendor, isLoading } = useVendor(idSafe);

  if (isLoading) {
    return (
      <div className="op-empty-state">
        <div className="op-spinner op-spinner--lg" />
      </div>
    );
  }

  if (!vendor || !idSafe) {
    return <div className="op-alert op-alert--danger">{t("vendors.notFound", "Vendor not found")}</div>;
  }

  const v = vendor as Record<string, unknown>;
  const name = String(v["name"] ?? `Vendor #${idSafe.slice(0, 8)}`);
  const category = String(v["category"] ?? "");
  const tier = String(v["tier"] ?? "");
  const subtitle = [category, tier].filter(Boolean).join(" · ") || undefined;
  const status = String(v["status"] ?? "active");
  const statusColor = STATUS_COLOR_MAP[status] ?? "gray";
  const statusLabel = status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  return (
    <RecordDetailShell
      breadcrumbs={[
        { label: t("vendors.title", "Vendors"), href: "/vendors" },
        { label: t("vendors.all", "All Vendors"), href: "/vendors/list" },
        { label: name, href: "" },
      ]}
      title={name}
      subtitle={subtitle}
      status={{ label: statusLabel, color: statusColor }}
      tabs={[
        { id: "overview",    label: t("common.overview", "Overview"),    href: `/vendors/list/${idSafe}/overview` },
        { id: "rfqs",        label: t("vendors.rfqs", "RFQs"),        href: `/vendors/list/${idSafe}/rfqs` },
        { id: "pos",         label: t("vendors.pos", "POs"),         href: `/vendors/list/${idSafe}/pos` },
        { id: "evaluations", label: t("vendors.evaluations", "Evaluations"), href: `/vendors/list/${idSafe}/evaluations` },
        { id: "contacts",    label: t("vendors.contacts", "Contacts"),    href: `/vendors/list/${idSafe}/contacts` },
        { id: "activity",    label: t("common.activity", "Activity"),    href: `/vendors/list/${idSafe}/activity` },
      ]}
      actions={[
        {
          label: t("vendors.evaluate", "Evaluate"),
          variant: "primary",
          onClick: () => navigate(`/vendors/list/${idSafe}/evaluate`),
        },
        {
          label: t("actions.edit", "Edit"),
          variant: "secondary",
          onClick: () => navigate(`/vendors/list/${idSafe}/overview?edit=1`),
        },
      ]}
    >
      <Outlet />
    </RecordDetailShell>
  );
}
