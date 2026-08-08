import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { usePresales } from "../hooks";
import { DataTable } from "@shared/components/data/DataTable";
import { EmptyState } from "@shared/components/feedback/EmptyState";
import { format } from "date-fns";

const STATUS_COLORS: Record<string, string> = {
  draft: "gray", submitted: "blue", in_review: "yellow",
  approved: "green", rejected: "red",
};

export default function PresalesList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const { data, isLoading } = usePresales(status ? { status } : undefined);
  const presales: Record<string, unknown>[] = Array.isArray(data)
    ? data
    : ((data as { items?: Record<string, unknown>[] } | undefined)?.items
      ?? (data as { presales?: Record<string, unknown>[] } | undefined)?.presales
      ?? []);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("presales.title", "Presales Requests")}</h1>
          <p className="op-page-subtitle">{t("presales.subtitle", "Technical evaluations, BOMs, and architecture proposals.")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => navigate("/presales/new")}>+ {t("presales.newRequest", "New Request")}</button>
        </div>
      </div>

      <div style={{ marginBottom: "var(--op-space-4)" }}>
        <select className="op-input" style={{ maxWidth: "12rem" }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">{t("presales.allStatuses", "All Statuses")}</option>
          {["draft","submitted","in_review","approved","rejected"].map(s =>
            <option key={s} value={s}>{t(`presales.status.${s}`, s)}</option>)}
        </select>
      </div>

      {!isLoading && presales.length === 0
        ? <EmptyState title={t("presales.noRequests", "No presales requests")} description={t("presales.createDesc", "Create a technical request linked to an opportunity.")} action={<button className="op-btn op-btn--primary" onClick={() => navigate("/presales/new")}>{t("presales.newRequest", "New request")}</button>} />
        : (
          <DataTable<Record<string, unknown>>
            loading={isLoading}
            columns={[
              { key: "title",       header: t("common.title", "Title") },
              { key: "customerName",header: t("common.company", "Customer") },
              { key: "status",      header: t("common.status", "Status"),
                render: (v) => <span className={`op-badge op-badge--${STATUS_COLORS[String(v)] ?? "gray"}`}>{String(v)}</span> },
              { key: "assignedTo",  header: t("presales.seAssigned", "SE Assigned") },
              { key: "createdAt",   header: t("common.createdAt", "Created"),
                render: (v) => v ? format(new Date(String(v)), "MMM d, yyyy") : "—" },
            ]}
            data={presales}
            onRowClick={(row) => navigate(`/presales/${String(row.id ?? "")}`)}
          />
        )
      }
    </div>
  );
}

