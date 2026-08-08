import React, { useState } from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Building2, Factory, BarChart3, User, Globe, MapPin, Tag, ReceiptText, DollarSign, ArrowLeftRight, Calendar } from "lucide-react";
import {
  useListCrmActivities,
  getListCrmActivitiesQueryKey,
  useCreateCrmActivity,
  useUpdateCrmActivity,
  useDeleteCrmActivity,
} from "@workspace/api-client-react";
import type { CrmActivity } from "@workspace/api-client-react";
import { RecordDetailSidebarShell, type SidebarSection } from "@shared/components/RecordDetailSidebarShell";
import { RelatedRecordList } from "@shared/components/RelatedRecordList";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { RelationshipGraphPanel } from "@shared/ui-kit/patterns/RelationshipGraphPanel";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import { QueryStaleBanner } from "@shared/components/QueryStaleBanner";
import { FilePreviewModal } from "@shared/components/files/FilePreviewModal";
import { FileVersionsModal } from "@shared/components/files/FileVersionsModal";
import { useCollabStream } from "@shared/hooks/useCollabStream";
import { ConflictResolutionModal } from "@shared/components/ConflictResolutionModal";
import { useOptimisticSave } from "@shared/hooks/useOptimisticSave";
import { AccountHierarchyTree } from "../components/AccountHierarchyTree";
import { AccountTeamPanel } from "../components/AccountTeamPanel";
import { HealthTrendChart } from "../components/HealthTrendChart";
import { EmailCompose } from "../components/EmailCompose";
import { EmailThreadView } from "../components/EmailThreadView";
import type { EmailMessage } from "../api";
import { useCrmEmails } from "../hooks";
import {
  useCrmAccount,
  useCrmAccountHealthScore,
  useComputeCrmAccountHealth,
  useCrmAccountMetrics,
  useCrmAccountContacts,
  useCrmAccountOpportunities,
  useCrmAccountTimeline,
  useCrmAccountFiles,
  useUpdateCrmAccount,
} from "../hooks";

// ── Types ──────────────────────────────────────────────────────────────────────

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(n?: number) {
  return n != null
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n)
    : "—";
}

// ── HealthScoreCard ────────────────────────────────────────────────────────────

function HealthScoreCard({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, error } = useCrmAccountHealthScore(accountId);
  const healthData = data as {
    healthScore: number;
    churnRisk: string;
    components?: {
      supportTicketScore: number;
      contractRenewalScore: number;
      engagementScore: number;
      paymentScore: number;
    };
    computedAt?: string;
  } | undefined;
  const computeMutation = useComputeCrmAccountHealth();

  const isNotFound = (error as (Error & { status?: number }) | null)?.status === 404;

  // Auto-compute when score is missing or stale (> 24 hours old)
  React.useEffect(() => {
    if (isLoading || computeMutation.isPending) return;
    if (!healthData) return;
    const shouldCompute =
      !healthData.computedAt ||
      Date.now() - new Date(healthData.computedAt).getTime() > 24 * 60 * 60 * 1000;
    if (shouldCompute) {
      computeMutation.mutate({});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [healthData, isLoading]);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2].map(i => <div key={i} style={{ height: 20, background: "var(--op-bg)", borderRadius: 4 }} />)}
      </div>
    );
  }

  if (isNotFound || !healthData) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
        <div style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>{t("crm.healthScore.noScore", "No health score computed yet.")}</div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => computeMutation.mutate({})} disabled={computeMutation.isPending}>
          {computeMutation.isPending ? t("crm.healthScore.computing", "Computing…") : t("crm.healthScore.compute", "Compute")}
        </button>
      </div>
    );
  }

  const score = healthData.healthScore;
  const scoreColor = score >= 70 ? "var(--op-success)" : score >= 40 ? "var(--op-badge-amber)" : "var(--op-danger)";
  const componentRows = healthData.components ? [
    { label: t("crm.healthScore.support",    "Support"),    weight: "30%", value: healthData.components.supportTicketScore },
    { label: t("crm.healthScore.contract",   "Contract"),   weight: "30%", value: healthData.components.contractRenewalScore },
    { label: t("crm.healthScore.engagement", "Engagement"), weight: "20%", value: healthData.components.engagementScore },
    { label: t("crm.healthScore.payment",    "Payment"),    weight: "20%", value: healthData.components.paymentScore },
  ] : [];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontSize: "2rem", fontWeight: 700, color: scoreColor, lineHeight: 1 }}>{score}</span>
          <div>
            <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("crm.healthScore.title", "Health Score")}</div>
            <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: "9999px", background: scoreColor + "20", color: scoreColor, fontSize: "0.7rem", fontWeight: 600, textTransform: "capitalize" }}>
              {healthData.churnRisk} {t("crm.healthScore.churnRisk", "churn risk")}
            </span>
          </div>
        </div>
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => computeMutation.mutate({})}
          disabled={computeMutation.isPending}
          aria-label={t("crm.healthScore.recompute", "Recompute health score")}
        >
          {computeMutation.isPending ? t("crm.healthScore.computing", "Computing…") : "↻"}
        </button>
      </div>
      {componentRows.length > 0 && (
        <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.5rem" }}>
          {componentRows.map(({ label, weight, value }) => {
            const barColor = value >= 70 ? "var(--op-success)" : value >= 40 ? "var(--op-badge-amber)" : "var(--op-danger)";
            return (
              <div key={label}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "0.2rem" }}>
                  <span style={{ fontWeight: 500 }}>{label} <span style={{ color: "var(--op-muted)", fontWeight: 400 }}>({weight})</span></span>
                  <span style={{ fontWeight: 600, color: barColor }}>{value}</span>
                </div>
                <div style={{ height: 5, borderRadius: 3, background: "var(--op-border-light)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.min(value, 100)}%`, background: barColor, borderRadius: 3, transition: "width 0.3s" }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {healthData.computedAt && (
        <div style={{ marginTop: "0.5rem", fontSize: "0.7rem", color: "var(--op-muted)" }}>
          {t("crm.healthScore.lastComputed", "Last computed:")} {new Date(healthData.computedAt).toLocaleString()}
        </div>
      )}
    </div>
  );
}

// ── Tab: Overview ──────────────────────────────────────────────────────────────

export function AccountOverviewTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data: metrics, isLoading: metricsLoading } = useCrmAccountMetrics(id ?? "");
  const metricsData = metrics as {
    totalRevenue?: number;
    openOpportunitiesValue?: number;
    openTicketsCount?: number;
  } | undefined;

  const kpis = [
    { label: t("crm.totalRevenue", "Total Revenue"),       value: fmt(metricsData?.totalRevenue),                                                 icon: "REV", color: "var(--op-success)" },
    { label: t("crm.openOppsValue", "Open Opps Value"),    value: fmt(metricsData?.openOpportunitiesValue),                                       icon: "OPP", color: "var(--op-accent)" },
    { label: t("crm.openTickets", "Open Tickets"),         value: metricsData?.openTicketsCount != null ? String(metricsData.openTicketsCount) : "—", icon: "TKT", color: "var(--op-badge-amber)" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div className="op-grid--3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1rem" }}>
        {kpis.map(kpi => (
          <div key={kpi.label} className="op-section-card" style={{ padding: "1rem", display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span style={{ fontSize: "1.5rem" }}>{kpi.icon}</span>
            <div>
              <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{kpi.label}</div>
              {metricsLoading
                ? <div style={{ height: 20, width: 80, background: "var(--op-bg)", borderRadius: 4, marginTop: 2 }} />
                : <div style={{ fontSize: "1.125rem", fontWeight: 700, color: kpi.color }}>{kpi.value}</div>
              }
            </div>
          </div>
        ))}
      </div>
      <div className="op-section-card" style={{ padding: "1.25rem" }}>
        <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: "0.75rem" }}>{t("crm.healthScores", "Health Scores")}</div>
        <HealthScoreCard accountId={id!} />
      </div>
      <div className="op-section-card" style={{ padding: "1.25rem" }}>
        <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: "0.75rem" }}>{t("crm.healthTrend", "Health Trend")}</div>
        <HealthTrendChart accountId={id!} />
      </div>
    </div>
  );
}

// ── Tab: Relationships ─────────────────────────────────────────────────────────

export function AccountRelationshipsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.relationships", "Relationships")}</span>
      </div>
      <div className="op-section-card__body">
        <RelationshipGraphPanel
          sourceType="crm_account"
          sourceId={id ?? ""}
          title={t("crm.dynamicRelationships", "Dynamic Relationships")}
          onNavigate={(targetType, targetId) => navigate(`/${targetType}/${targetId}`)}
          linkTargets={[
            { type: "account", label: "Account" },
            { type: "contact", label: "Contact" },
            { type: "deal", label: "Deal" },
            { type: "opportunity", label: "Opportunity" },
            { type: "ticket", label: "Ticket" },
            { type: "project", label: "Project" },
            { type: "invoice", label: "Invoice" },
            { type: "order", label: "Order" },
          ]}
        />
      </div>
    </div>
  );
}

// ── Tab: Contacts ──────────────────────────────────────────────────────────────

export function AccountContactsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data, isLoading } = useCrmAccountContacts(id ?? "");
  const contactsData = Array.isArray(data) ? data as Array<{ id: string; name?: string; firstName?: string; lastName?: string; title?: string; email?: string }> : (data as { items?: Array<{ id: string; name?: string; firstName?: string; lastName?: string; title?: string; email?: string }> } | undefined)?.items ?? [];

  const records = contactsData.map(c => ({
    id: c.id,
    title: c.name ?? ([c.firstName, c.lastName].filter(Boolean).join(" ") || c.id),
    subtitle: c.title ?? c.email,
    href: `/crm/contacts/${c.id}`,
  }));

  return (
    <RelatedRecordList
      title={t("crm.contacts", "Contacts")}
      records={records}
      isLoading={isLoading}
      onAdd={() => navigate(`/crm/contacts/new?accountId=${id}`)}
      emptyMessage={t("crm.noContactsLinked", "No contacts linked to this account")}
    />
  );
}

// ── Tab: Opportunities ─────────────────────────────────────────────────────────

export function AccountOpportunitiesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; name?: string; stage?: string; estimatedValue?: string | number | null }[]>({
    queryKey: ["account-opportunities", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; name?: string; stage?: string; estimatedValue?: string | number | null }[]>(`/api/leads/opportunities?accountId=${id}&limit=500`)
    ),
    enabled: !!id,
    retry: false,
  });

  const items = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? []));

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.opportunities", "Opportunities")}</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {t("crm.noOpportunitiesLinked", "No opportunities linked to this account")}
        </div>
      ) : (
        items.map((opp, i) => (
          <div key={String(opp.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="opportunity"
                id={String(opp.id ?? "")}
                label={String(opp.name ?? opp.id ?? "")}
                status={String(opp.stage ?? "")}
              />
            </div>
            {opp.estimatedValue != null && (
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-secondary)", flexShrink: 0 }}>
                {fmt(Number(opp.estimatedValue))}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── Tab: Orders ────────────────────────────────────────────────────────────────

export function AccountOrdersTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; orderNumber?: string; status?: string; total?: number }[]>({
    queryKey: ["account-orders", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; orderNumber?: string; status?: string; total?: number }[]>(`/api/commerce/orders?accountId=${id}`)
    ),
    enabled: !!id,
    retry: false,
  });

  const records = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? [])).map(o => ({
    id: String(o.id ?? ""),
    title: String(o.orderNumber ?? o.id ?? ""),
    subtitle: o.total != null ? fmt(Number(o.total)) : undefined,
    status: String(o.status ?? ""),
    href: `/commerce/orders/${String(o.id ?? "")}`,
  }));

  return (
    <RelatedRecordList
      title={t("crm.orders", "Orders")}
      records={records}
      isLoading={isLoading}
      emptyMessage={t("crm.noOrdersLinked", "No orders linked to this account")}
    />
  );
}

// ── Tab: Tickets ───────────────────────────────────────────────────────────────

export function AccountTicketsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; subject?: string; status?: string; priority?: string }[]>({
    queryKey: ["account-tickets", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; subject?: string; status?: string; priority?: string }[]>(`/api/tickets?accountId=${id}`)
    ),
    enabled: !!id,
    retry: false,
  });

  const items = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? []));

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.tickets", "Tickets")}</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {t("crm.noTicketsLinked", "No tickets linked to this account")}
        </div>
      ) : (
        items.map((ticket, i) => (
          <div key={String(ticket.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="ticket"
                id={String(ticket.id ?? "")}
                label={String(ticket.subject ?? ticket.id ?? "")}
                status={String(ticket.status ?? "")}
              />
            </div>
            {String(ticket.priority ?? "") && (
              <span style={{ fontSize: 11, color: "var(--op-muted)", flexShrink: 0 }}>
                {String(ticket.priority ?? "")}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── Tab: Invoices ──────────────────────────────────────────────────────────────

export function AccountInvoicesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; invoiceNumber?: string; status?: string; total?: number }[]>({
    queryKey: ["account-invoices", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; invoiceNumber?: string; status?: string; total?: number }[]>(`/api/finance/invoices?accountId=${id}`)
    ),
    enabled: !!id,
    retry: false,
  });

  const items = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? []));

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.invoices", "Invoices")}</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {t("crm.noInvoicesLinked", "No invoices linked to this account")}
        </div>
      ) : (
        items.map((inv, i) => (
          <div key={String(inv.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="invoice"
                id={String(inv.id ?? "")}
                label={String(inv.invoiceNumber ?? inv.id ?? "")}
                status={String(inv.status ?? "")}
              />
            </div>
            {inv.total != null && (
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-secondary)", flexShrink: 0 }}>
                {fmt(Number(inv.total))}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── Tab: Projects ──────────────────────────────────────────────────────────────

export function AccountProjectsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; name?: string; status?: string }[]>({
    queryKey: ["account-projects", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; name?: string; status?: string }[]>(`/api/projects?accountId=${id}`)
    ),
    enabled: !!id,
    retry: false,
  });

  const items = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? []));

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.projects", "Projects")}</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {t("crm.noProjectsLinked", "No projects linked to this account")}
        </div>
      ) : (
        items.map((p, i) => (
          <div key={String(p.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="project"
                id={String(p.id ?? "")}
                label={String(p.name ?? p.id ?? "")}
                status={String(p.status ?? "")}
              />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ── Tab: Service ───────────────────────────────────────────────────────────────

export function AccountServiceTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<{ id: string; subject?: string; status?: string; equipmentName?: string }[]>({
    queryKey: ["account-service-orders", id],
    queryFn: () => import("@workspace/api-client-react").then(m =>
      m.customFetch<{ id: string; subject?: string; status?: string; equipmentName?: string }[]>(`/api/service/orders?crmAccountId=${id}`)
    ),
    enabled: !!id,
    retry: false,
  });

  const items = (Array.isArray(data) ? data : ((data as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? []));

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.serviceOrders", "Service Orders")}</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {t("crm.noServiceOrdersLinked", "No service orders linked to this account")}
        </div>
      ) : (
        items.map((s, i) => (
          <div key={String(s.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="service-order"
                id={String(s.id ?? "")}
                label={String(s.subject ?? s.id ?? "")}
                status={String(s.status ?? "")}
              />
            </div>
            {String(s.equipmentName ?? "") && (
              <span style={{ fontSize: 11, color: "var(--op-muted)", flexShrink: 0 }}>
                {String(s.equipmentName ?? "")}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── Tab: Activities (logged CRM activities) ────────────────────────────────────

const ACTIVITY_ICONS: Record<string, string> = { call: "CLL", email: "EML", meeting: "MTG", task: "TSK", note: "NTE" };
const ACTIVITY_STATUS_COLORS: Record<string, string> = { planned: "var(--op-accent)", done: "var(--op-success)", cancelled: "var(--op-danger)" };
const EMPTY_ACTIVITY_FORM = { activityType: "call" as const, subject: "", description: "", dueDate: "", assignedToUserId: "", status: "planned" as const };

export function AccountActivitiesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const queryParams = { entityType: "account", entityId: id! };
  const { data: activities, isLoading } = useListCrmActivities(queryParams);
  const createActivity = useCreateCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });
  const updateActivity = useUpdateCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });
  const deleteActivity = useDeleteCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });

  const [showForm, setShowForm] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY_ACTIVITY_FORM);

  const sorted = [...(Array.isArray(activities) ? activities as CrmActivity[] : [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createActivity.mutate(
      { data: { ...form, entityType: "account", entityId: id!, dueDate: form.dueDate || undefined, description: form.description || undefined } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_ACTIVITY_FORM); } },
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "1rem" }}>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ {t("crm.logActivity", "Log Activity")}</button>
      </div>
      {showForm && (
        <form className="op-section-card form-op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "1rem" }}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.type", "Type")}</label>
              <select className="op-input" value={form.activityType} onChange={e => setForm(f => ({ ...f, activityType: e.target.value as typeof form.activityType }))}>
                {["call","email","meeting","task","note"].map(type => <option key={type} value={type}>{type.charAt(0).toUpperCase() + type.slice(1)}</option>)}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.subject", "Subject")}</label>
              <input className="op-input" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.dueDate", "Due Date")}</label>
              <input className="op-input" type="datetime-local" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.assignedTo", "Assigned To (User ID)")}</label>
              <input className="op-input" value={form.assignedToUserId} onChange={e => setForm(f => ({ ...f, assignedToUserId: e.target.value }))} required />
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">{t("common.description", "Description")}</label>
              <textarea className="op-input" rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createActivity.isPending}>{createActivity.isPending ? t("common.saving", "Saving…") : t("common.save", "Save")}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("common.cancel", "Cancel")}</button>
          </div>
        </form>
      )}
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[1,2,3].map(i => <div key={i} style={{ height: 72, background: "var(--op-bg)", borderRadius: 6 }} />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="op-section-card" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
          <div style={{ fontSize: "2rem", marginBottom: 8 }}>ACT</div>
          <div style={{ fontWeight: 600 }}>{t("crm.noActivitiesYet", "No activities yet")}</div>
        </div>
      ) : (
        <div style={{ position: "relative", paddingLeft: "2rem" }}>
          <div style={{ position: "absolute", left: "0.75rem", top: 0, bottom: 0, width: "2px", background: "var(--op-border-light)" }} />
          {sorted.map(activity => (
            <div key={activity.id} style={{ position: "relative", marginBottom: "1.25rem" }}>
              <div style={{ position: "absolute", left: "-1.75rem", top: "0.25rem", width: "1.5rem", height: "1.5rem", borderRadius: "50%", background: "var(--op-white)", border: "2px solid var(--op-gray-200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.75rem" }}>
                {ACTIVITY_ICONS[activity.activityType] ?? "•"}
              </div>
              <div className="op-section-card" style={{ padding: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{activity.subject}</span>
                    <span className="op-badge op-badge-neutral" style={{ marginLeft: "0.5rem", fontSize: "0.7rem" }}>{activity.activityType}</span>
                    <span className="op-badge" style={{ marginLeft: "0.25rem", fontSize: "0.7rem", background: (ACTIVITY_STATUS_COLORS[activity.status] ?? "var(--op-muted)") + "20", color: ACTIVITY_STATUS_COLORS[activity.status] ?? "var(--op-muted)" }}>{activity.status}</span>
                  </div>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    {activity.status === "planned" && (
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateActivity.mutate({ id: activity.id, data: { status: "done" } })}>{t("crm.markDone", "Mark Done")}</button>
                    )}
                    <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => deleteActivity.mutate({ id: activity.id })}>{t("common.delete", "Delete")}</button>
                  </div>
                </div>
                {activity.description && <p style={{ margin: "0.5rem 0 0", color: "var(--op-muted)", fontSize: "0.875rem" }}>{activity.description}</p>}
                <div style={{ marginTop: "0.5rem", fontSize: "0.75rem", color: "var(--op-muted)", display: "flex", gap: "1rem" }}>
                  {activity.dueDate && <span>{t("common.due", "Due")}: {new Date(activity.dueDate).toLocaleString()}</span>}
                  <span>{t("common.created", "Created")}: {new Date(activity.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Tab: Email (compose + thread view + tracking) ─────────────────────────────

export function AccountEmailsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data, isLoading, refetch } = useCrmEmails("account", id ?? "");
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [replyTo, setReplyTo] = React.useState<EmailMessage | undefined>(undefined);

  const handleReply = (message: EmailMessage) => {
    setReplyTo(message);
    setComposeOpen(true);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setComposeOpen(o => !o); setReplyTo(undefined); }}
          aria-label={t("crm.composeEmail", "Compose Email")}
        >
          + {t("crm.composeEmail", "Compose Email")}
        </button>
      </div>

      {composeOpen && (
        <EmailCompose
          entityType="account"
          entityId={id ?? ""}
          to={replyTo?.from ?? undefined}
          subjectPrefix={replyTo ? `Re: ${replyTo.subject}` : undefined}
          inReplyTo={replyTo?.id}
          onSent={() => { setComposeOpen(false); setReplyTo(undefined); void refetch(); }}
          onCancel={() => { setComposeOpen(false); setReplyTo(undefined); }}
        />
      )}

      <EmailThreadView data={data} isLoading={isLoading} onReply={handleReply} />
    </div>
  );
}

// ── Tab: Hierarchy ─────────────────────────────────────────────────────────────

export function AccountHierarchyTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: "1rem" }}>{t("crm.accountHierarchy", "Account Hierarchy")}</div>
      <AccountHierarchyTree accountId={id!} />
    </div>
  );
}

// ── Tab: Team ──────────────────────────────────────────────────────────────────

export function AccountTeamTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: "1rem" }}>{t("crm.accountTeam", "Account Team")}</div>
      <AccountTeamPanel accountId={id!} />
    </div>
  );
}

// ── Tab: Activity (timeline) ───────────────────────────────────────────────────

export function AccountActivityTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data, isLoading } = useCrmAccountTimeline(id ?? "");

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <ActivityTimeline
        events={((data as { events?: import("@shared/components/ActivityTimeline").TimelineEvent[] } | undefined)?.events ?? [])}
        isLoading={isLoading}
        emptyMessage={t("crm.noActivityYet", "No activity recorded for this account yet")}
      />
    </div>
  );
}

// ── Tab: Files ─────────────────────────────────────────────────────────────────

export function AccountFilesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data, isLoading } = useCrmAccountFiles(id ?? "");
  const files = Array.isArray(data) ? data : (data as { items?: unknown[] } | undefined)?.items ?? [];
  const [previewFile, setPreviewFile] = useState<{ id: string; fileName: string; mimeType?: string | null; sizeBytes?: number | null; latestVersion?: number | null } | null>(null);
  const [versionsFor, setVersionsFor] = useState<{ fileId: string; fileName: string; latestVersion: number } | null>(null);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2, 3].map(i => <div key={i} style={{ height: 48, background: "var(--op-bg)", borderRadius: 6 }} />)}
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="op-section-card" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
        <div style={{ fontSize: "2rem", marginBottom: 8 }}>DOC</div>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("common.noFilesAttached", "No files attached")}</div>
        <div style={{ fontSize: "0.8rem" }}>{t("common.uploadFilesHint", "Upload files to attach them to this account.")}</div>
      </div>
    );
  }

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      {files.map((f, i) => (
        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.75rem 1rem", borderBottom: i < files.length - 1 ? "1px solid var(--op-gray-100)" : "none" }}>
          <span style={{ fontSize: "1.25rem" }}>FILE</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontWeight: 500, fontSize: "0.875rem", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              onClick={() => setPreviewFile({ id: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), mimeType: f.mimeType as string | undefined, sizeBytes: f.sizeBytes != null ? Number(f.sizeBytes) : f.size != null ? Number(f.size) : null, latestVersion: f.latestVersion != null ? Number(f.latestVersion) : null })}
              title={String(f.fileName ?? f.name ?? "")}
            >
              {String(f.fileName ?? f.name ?? "")}
            </div>
            {(f.confirmedAt || f.uploadedAt || f.createdAt) && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{new Date(String(f.confirmedAt ?? f.uploadedAt ?? f.createdAt)).toLocaleDateString()}</div>}
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{(Number(f.sizeBytes ?? f.size ?? 0) / 1024).toFixed(1)} KB</span>
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setVersionsFor({ fileId: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), latestVersion: f.latestVersion != null ? Number(f.latestVersion) : 1 })}
            aria-label={t("common.files", "Version history")}
          >
            {t("common.files", "Files")}
          </button>
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setPreviewFile({ id: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), mimeType: f.mimeType as string | undefined, sizeBytes: f.sizeBytes != null ? Number(f.sizeBytes) : f.size != null ? Number(f.size) : null, latestVersion: f.latestVersion != null ? Number(f.latestVersion) : null })}
            aria-label={t("files.preview", "Preview")}
          >
            {t("files.preview", "Preview")}
          </button>
        </div>
      ))}
      <FilePreviewModal open={!!previewFile} file={previewFile} onClose={() => setPreviewFile(null)} />
      <FileVersionsModal
        open={!!versionsFor}
        fileId={versionsFor?.fileId ?? ""}
        fileName={versionsFor?.fileName ?? ""}
        latestVersion={versionsFor?.latestVersion ?? 1}
        onClose={() => setVersionsFor(null)}
      />
    </div>
  );
}

// ── AI Insights Sidebar ────────────────────────────────────────────────────────

function AccountSidebarAIInsights({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data: opportunities } = useCrmAccountOpportunities(accountId);
  const oppsList = Array.isArray(opportunities) ? opportunities : [];
  const totalOpps = oppsList.length;

  const { data: healthData } = useCrmAccountHealthScore(accountId);
  const healthScore = (healthData as { healthScore?: number; churnRisk?: string } | undefined)?.healthScore;
  const churnRisk = (healthData as { healthScore?: number; churnRisk?: string } | undefined)?.churnRisk;

  const riskColor = !healthScore ? "var(--op-muted)" : healthScore >= 70 ? "var(--op-success)" : healthScore >= 40 ? "var(--op-warning)" : "var(--op-danger)";
  const riskLabel = !healthScore ? "—" : churnRisk ?? (healthScore >= 70 ? "Low" : healthScore >= 40 ? "Medium" : "High");

  return (
    <div>
      <div className="op-section-card" style={{ padding: "0.75rem", marginBottom: "0.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {t("crm.aiInsights.opportunities", "Opportunities")}
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--op-accent)" }}>{totalOpps}</div>
        </div>
      </div>
      <div className="op-section-card" style={{ padding: "0.75rem", marginBottom: "0.5rem" }}>
        <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
          {t("crm.aiInsights.riskStatus", "Risk Status")}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: riskColor, flexShrink: 0 }} />
          <span style={{ fontSize: "0.875rem", fontWeight: 600, color: riskColor, textTransform: "capitalize" }}>{riskLabel}</span>
        </div>
      </div>
      <button
        className="op-btn op-btn--ghost op-btn--sm"
        style={{ width: "100%", justifyContent: "center", fontSize: "0.8rem" }}
        onClick={() => navigate(`/crm/accounts/${accountId}/overview`)}
      >
        {t("crm.aiInsights.viewDetails", "View Account Details →")}
      </button>
    </div>
  );
}

// ── Sidebar Components ─────────────────────────────────────────────────────────

function SidebarFieldRow({ label, value, icon }: { label: string; value?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 10, padding: "8px 0" }}>
      {icon && <span style={{ fontSize: 14, color: "var(--op-muted)" }}>{icon}</span>}
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12, color: "var(--op-muted)", marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 14, color: "var(--op-text)" }}>{value ?? "—"}</div>
      </div>
    </div>
  );
}

function AccountSidebarFields({ accountId }: { accountId: string }) {
  const { data: account, isLoading } = useCrmAccount(accountId);
  const t = useTranslation().t;
  
  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} style={{ height: 36, background: "var(--op-bg)", borderRadius: 4 }} />
        ))}
      </div>
    );
  }

  const accountData = account as Record<string, unknown>;
  
  return (
    <div>
      <SidebarFieldRow 
        label={t("crm.companyName", "Company Name")} 
        value={String(accountData?.companyName ?? "")} 
        icon={<Building2 size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.industry", "Industry")} 
        value={accountData?.industry ? String(accountData.industry) : undefined} 
        icon={<Factory size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.sizeTier", "Size Tier")} 
        value={accountData?.sizeTier ? String(accountData.sizeTier) : undefined} 
        icon={<BarChart3 size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.ownerId", "Owner")} 
        value={accountData?.ownerId ? String(accountData.ownerId).slice(0, 8) : undefined} 
        icon={<User size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.website", "Website")} 
        value={accountData?.website ? (
          <a href={String(accountData.website)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--op-accent)", textDecoration: "none" }}>
            {String(accountData.website)}
          </a>
        ) : undefined} 
        icon={<Globe size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.billingAddress", "Billing Address")} 
        value={accountData?.billingAddress ? String(accountData.billingAddress) : undefined} 
        icon={<MapPin size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.segments", "Segments")} 
        value={Array.isArray(accountData?.segments) && (accountData.segments as unknown[]).length
          ? (accountData.segments as string[]).join(", ")
          : undefined} 
        icon={<Tag size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.taxId", "Tax ID")} 
        value={accountData?.taxId ? String(accountData.taxId) : undefined} 
        icon={<ReceiptText size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.creditLimit", "Credit Limit")} 
        value={accountData?.creditLimit != null ? `$${Number(accountData.creditLimit).toLocaleString()}` : undefined} 
        icon={<DollarSign size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.preferredCurrency", "Preferred Currency")} 
        value={accountData?.preferredCurrency ? String(accountData.preferredCurrency) : undefined} 
        icon={<ArrowLeftRight size={14} />} 
      />
      <SidebarFieldRow 
        label={t("crm.paymentTerms", "Payment Terms")} 
        value={accountData?.paymentTerms ? String(accountData.paymentTerms) : undefined} 
        icon={<Calendar size={14} />} 
      />
    </div>
  );
}

function AccountSidebarContacts({ accountId }: { accountId: string }) {
  const { data: contacts, isLoading } = useCrmAccountContacts(accountId);
  const t = useTranslation().t;
  const navigate = useNavigate();
  
  const contactsList = Array.isArray(contacts) ? contacts : [];
  
  return (
    <div>
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={{ height: 44, background: "var(--op-bg)", borderRadius: 4 }} />
          ))}
        </div>
      ) : contactsList.length === 0 ? (
        <div style={{ textAlign: "center", padding: "16px 0", color: "var(--op-muted)", fontSize: 13 }}>
          {t("crm.noContactsLinked", "No contacts linked")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {contactsList.slice(0, 5).map((contact: { id: string; firstName?: string; lastName?: string; name?: string; title?: string }) => (
            <div 
              key={contact.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: 8,
                borderRadius: 6,
                cursor: "pointer",
                transition: "background 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--op-bg)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              onClick={() => navigate(`/crm/contacts/${contact.id}`)}
            >
              <div style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: "var(--op-accent)",
                color: "var(--op-white)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                fontWeight: 600,
              }}>
                {(contact.firstName?.[0] || "C") + (contact.lastName?.[0] || "")}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--op-text)" }}>
                  {[contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.name}
                </div>
                {contact.title && (
                  <div style={{ fontSize: 12, color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {contact.title}
                  </div>
                )}
              </div>
            </div>
          ))}
          {contactsList.length > 5 && (
            <Link
              to={`/crm/accounts/${accountId}/contacts`}
              style={{
                display: "block",
                textAlign: "center",
                padding: 8,
                fontSize: 13,
                color: "var(--op-accent)",
                textDecoration: "none",
                fontWeight: 500,
              }}
            >
              View all {contactsList.length} contacts →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function AccountSidebarOpportunities({ accountId }: { accountId: string }) {
  const { data: opportunities, isLoading } = useCrmAccountOpportunities(accountId);
  const t = useTranslation().t;
  const navigate = useNavigate();
  
  const oppsList = Array.isArray(opportunities) ? opportunities : [];
  
  const fmt = (amount?: number) => {
    return amount != null
      ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount)
      : "—";
  };
  
  return (
    <div>
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={{ height: 44, background: "var(--op-bg)", borderRadius: 4 }} />
          ))}
        </div>
      ) : oppsList.length === 0 ? (
        <div style={{ textAlign: "center", padding: "16px 0", color: "var(--op-muted)", fontSize: 13 }}>
          {t("crm.noOpportunitiesLinked", "No opportunities linked")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {oppsList.slice(0, 5).map((opp: { id: string; stage: string; name: string; value: unknown }) => (
            <div 
              key={opp.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: 8,
                borderRadius: 6,
                cursor: "pointer",
                transition: "background 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--op-bg)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              onClick={() => navigate(`/crm/opportunities/${opp.id}`)}
            >
              <div style={{
                width: 8,
                height: "100%",
                borderRadius: 4,
                background: opp.stage === "won" ? "var(--op-success)" : opp.stage === "lost" ? "var(--op-danger)" : "var(--op-accent)",
                flexShrink: 0,
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--op-text)" }}>
                  {opp.name}
                </div>
                <div style={{ fontSize: 12, color: "var(--op-muted)", display: "flex", justifyContent: "space-between" }}>
                  <span>{opp.stage}</span>
                  <span style={{ fontWeight: 600 }}>{fmt(opp.value as number | undefined)}</span>
                </div>
              </div>
            </div>
          ))}
          {oppsList.length > 5 && (
            <Link
              to={`/crm/accounts/${accountId}/opportunities`}
              style={{
                display: "block",
                textAlign: "center",
                padding: 8,
                fontSize: 13,
                color: "var(--op-accent)",
                textDecoration: "none",
                fontWeight: 500,
              }}
            >
              View all {oppsList.length} opportunities →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

// ── AccountDetail shell ────────────────────────────────────────────────────────

export default function AccountDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data: account, isLoading, dataUpdatedAt, refetch, isFetching } = useCrmAccount(id ?? "");
  const accountData = (account as {
    companyName?: string;
    industry?: string;
    sizeTier?: string;
    website?: string;
    billingAddress?: string;
    taxId?: string;
    creditLimit?: number;
    preferredCurrency?: string;
    paymentTerms?: string;
  } | undefined);
  const updateAccount = useUpdateCrmAccount();

  useCollabStream("account", id ?? "", {
    enabled: !!id,
    onEvent: (e) => { if (e.type === "update") void refetch(); },
  });

  const {
    save: saveAccount,
    conflict: accountConflict,
    resolveConflict: resolveAccountConflict,
    dismissConflict: dismissAccountConflict,
  } = useOptimisticSave<Record<string, unknown>, Record<string, unknown>>({
    mutationFn: (variables) => {
      return updateAccount.mutateAsync({ id: id ?? "", ...variables }) as Promise<Record<string, unknown>>;
    },
    onSuccess: () => void refetch(),
  });

  const [editOpen, setEditOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="op-page">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[40, 100, 48, 300].map((h, i) => (
            <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />
          ))}
        </div>
      </div>
    );
  }

  const base = `/crm/accounts/${id}`;

  const tabs = [
    { id: "overview",       label: t("common.overview", "Overview"),           href: `${base}/overview` },
    { id: "relationships",  label: t("crm.relationships", "Relationships"),    href: `${base}/relationships` },
    { id: "contacts",       label: t("crm.contacts", "Contacts"),              href: `${base}/contacts` },
    { id: "opportunities",  label: t("crm.opportunities", "Opportunities"),    href: `${base}/opportunities` },
    { id: "orders",         label: t("crm.orders", "Orders"),                  href: `${base}/orders` },
    { id: "tickets",        label: t("crm.tickets", "Tickets"),                href: `${base}/tickets` },
    { id: "invoices",       label: t("crm.invoices", "Invoices"),              href: `${base}/invoices` },
    { id: "projects",       label: t("crm.projects", "Projects"),              href: `${base}/projects` },
    { id: "service",        label: t("crm.service", "Service"),                href: `${base}/service` },
    { id: "email",          label: t("crm.email", "Email"),                    href: `${base}/email` },
    { id: "logged-activities", label: t("crm.activities", "Activities"),       href: `${base}/logged-activities` },
    { id: "hierarchy",      label: t("crm.hierarchy", "Hierarchy"),            href: `${base}/hierarchy` },
    { id: "team",           label: t("crm.team", "Team"),                      href: `${base}/team` },
    { id: "activity",       label: t("common.timeline", "Timeline"),           href: `${base}/activity` },
    { id: "files",          label: t("common.files", "Files"),                 href: `${base}/files` },
  ];

  const sidebarSections: SidebarSection[] = [
    {
      id: "ai-insights",
      title: t("crm.aiInsights.title", "AI Insights"),
      content: <AccountSidebarAIInsights accountId={id!} />,
      defaultOpen: true,
    },
    {
      id: "fields",
      title: t("crm.fields", "Fields"),
      content: <AccountSidebarFields accountId={id!} />,
      defaultOpen: true,
    },
    {
      id: "people",
      title: t("crm.people", "People"),
      content: <AccountSidebarContacts accountId={id!} />,
      defaultOpen: true,
    },
    {
      id: "opportunities",
      title: t("crm.opportunities", "Opportunities"),
      content: <AccountSidebarOpportunities accountId={id!} />,
      defaultOpen: true,
    },
  ];

  return (
    <>
      <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={() => void refetch()} isFetching={isFetching} />

      {accountConflict && (
        <ConflictResolutionModal
          isOpen={true}
          serverVersion={accountConflict.serverVersion}
          clientVersion={accountConflict.clientVersion}
          onResolve={(resolved) => void resolveAccountConflict(resolved)}
          onClose={dismissAccountConflict}
        />
      )}

      <RecordDetailSidebarShell
        breadcrumbs={[
          { label: t("nav.crm", "CRM"), href: "/crm" },
          { label: t("crm.accounts", "Accounts"), href: "/crm/accounts" },
          { label: accountData?.companyName ?? id ?? "", href: base },
        ]}
        title={accountData?.companyName ?? t("crm.account", "Account")}
        subtitle={[accountData?.industry, accountData?.sizeTier].filter(Boolean).join(" · ")}
        status={undefined}
        actions={[
          { label: t("common.edit", "Edit"),               onClick: () => setEditOpen(true), variant: "secondary" },
          { label: t("crm.logActivity", "Log Activity"),   onClick: () => setLogOpen(true), variant: "primary" },
        ]}
        tabs={tabs}
        sidebarSections={sidebarSections}
      >
        <Outlet />
      </RecordDetailSidebarShell>

      {editOpen && accountData && (
        <AccountEditModal
          accountId={id ?? ""}
          initial={accountData as Record<string, unknown>}
          onSave={(values) => { void saveAccount(values); setEditOpen(false); }}
          onClose={() => setEditOpen(false)}
        />
      )}
      {logOpen && (
        <LogActivityModal
          accountId={id ?? ""}
          onClose={() => setLogOpen(false)}
        />
      )}
    </>
  );
}

// ── Edit modal ─────────────────────────────────────────────────────────────────

interface AccountEditModalProps {
  accountId: string;
  initial: Record<string, unknown>;
  onSave: (values: Record<string, unknown>) => void;
  onClose: () => void;
}

function AccountEditModal({ accountId, initial, onSave, onClose }: AccountEditModalProps) {
  const { t } = useTranslation();
  const [values, setValues] = React.useState<Record<string, string>>({
    companyName: String(initial?.companyName ?? ""),
    industry: String(initial?.industry ?? ""),
    sizeTier: String(initial?.sizeTier ?? ""),
    website: String(initial?.website ?? ""),
    billingAddress: String(initial?.billingAddress ?? ""),
    taxId: String(initial?.taxId ?? ""),
    preferredCurrency: String(initial?.preferredCurrency ?? ""),
    paymentTerms: String(initial?.paymentTerms ?? ""),
    creditLimit: initial?.creditLimit != null ? String(initial.creditLimit) : "",
  });

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = () => {
    const payload: Record<string, unknown> = { ...values };
    payload.creditLimit = payload.creditLimit === "" ? null : Number(payload.creditLimit);
    if (payload.sizeTier === "") payload.sizeTier = null;
    if (payload.preferredCurrency === "") payload.preferredCurrency = null;
    if (payload.paymentTerms === "") payload.paymentTerms = null;
    onSave(payload);
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid var(--op-border)",
    borderRadius: 6,
    background: "var(--op-bg)",
    color: "var(--op-text)",
    fontSize: 13,
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
      onClick={onClose}
    >
      <div
        className="op-section-card"
        style={{ width: 460, maxWidth: "94vw", maxHeight: "88vh", overflow: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("common.edit", "Edit")}</span>
          <button className="op-btn op-btn--ghost" onClick={onClose} aria-label={t("common.close", "Close")}>×</button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.companyName", "Company Name")}
            <input style={inputStyle} value={values.companyName} onChange={set("companyName")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.industry", "Industry")}
            <input style={inputStyle} value={values.industry} onChange={set("industry")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.sizeTier", "Size Tier")}
            <select style={inputStyle} value={values.sizeTier} onChange={set("sizeTier")}>
              <option value="">—</option>
              <option value="SMB">SMB</option>
              <option value="Mid-Market">Mid-Market</option>
              <option value="Enterprise">Enterprise</option>
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.website", "Website")}
            <input style={inputStyle} value={values.website} onChange={set("website")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.billingAddress", "Billing Address")}
            <input style={inputStyle} value={values.billingAddress} onChange={set("billingAddress")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.taxId", "Tax ID")}
            <input style={inputStyle} value={values.taxId} onChange={set("taxId")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.preferredCurrency", "Preferred Currency")}
            <input style={inputStyle} value={values.preferredCurrency} onChange={set("preferredCurrency")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.paymentTerms", "Payment Terms")}
            <input style={inputStyle} value={values.paymentTerms} onChange={set("paymentTerms")} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.creditLimit", "Credit Limit")}
            <input style={inputStyle} type="number" value={values.creditLimit} onChange={set("creditLimit")} />
          </label>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button className="op-btn op-btn--ghost" onClick={onClose}>{t("common.cancel", "Cancel")}</button>
            <button className="op-btn op-btn--primary" onClick={submit} disabled={!values.companyName.trim()}>
              {t("common.save", "Save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Log Activity modal ─────────────────────────────────────────────────────────

interface LogActivityModalProps {
  accountId: string;
  onClose: () => void;
}

function LogActivityModal({ accountId, onClose }: LogActivityModalProps) {
  const { t } = useTranslation();
  const [verb, setVerb] = React.useState("call");
  const [context, setContext] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await import("@workspace/api-client-react").then((m) =>
        m.customFetch<{ id: string }>("/api/crm/activity-log", {
          method: "POST",
          body: JSON.stringify({
            entityType: "account",
            entityId: accountId,
            verb: verb.trim() || "call",
            context: context.trim() ? { summary: context.trim() } : null,
          }),
        })
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid var(--op-border)",
    borderRadius: 6,
    background: "var(--op-bg)",
    color: "var(--op-text)",
    fontSize: 13,
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
      onClick={onClose}
    >
      <div
        className="op-section-card"
        style={{ width: 420, maxWidth: "94vw" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("crm.logActivity", "Log Activity")}</span>
          <button className="op-btn op-btn--ghost" onClick={onClose} aria-label={t("common.close", "Close")}>×</button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.activityType", "Type")}
            <select style={inputStyle} value={verb} onChange={(e) => setVerb(e.target.value)}>
              <option value="call">Call</option>
              <option value="email">Email</option>
              <option value="meeting">Meeting</option>
              <option value="note">Note</option>
              <option value="task">Task</option>
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.activityDetails", "Details")}
            <textarea style={{ ...inputStyle, minHeight: 80, resize: "vertical" }} value={context} onChange={(e) => setContext(e.target.value)} />
          </label>
          {error && <span style={{ color: "var(--op-danger)", fontSize: 12 }}>{error}</span>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button className="op-btn op-btn--ghost" onClick={onClose} disabled={saving}>{t("common.cancel", "Cancel")}</button>
            <button className="op-btn op-btn--primary" onClick={() => void submit()} disabled={saving}>
              {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

