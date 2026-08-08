import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  title?: string;
  email?: string;
  phone?: string;
  lastContactedAt?: string;
}

interface Opportunity {
  id: string;
  name: string;
  stage: string;
  value?: number;
  amount?: number;
  estimatedValue?: string | number | null;
  closeDate?: string;
  probability?: number;
}

interface Invoice {
  id: string;
  invoiceNumber?: string;
  status: string;
  amount?: number;
  dueDate?: string;
  issuedAt?: string;
}

interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  createdAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(amount?: number) {
  if (amount == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

function fmtDate(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString();
}

function SkeletonRow({ cols = 4 }: { cols?: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} style={{ padding: "0.75rem 1rem" }}>
          <div style={{ height: 14, background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 4 }} />
        </td>
      ))}
    </tr>
  );
}

function EmptyState({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  return (
    <div style={{
      textAlign: "center", padding: "3rem",
      color: "var(--op-text-muted, var(--op-muted))",
    }}>
      <div style={{ fontSize: "2rem", marginBottom: 8 }}>{icon}</div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: "0.8rem" }}>{subtitle}</div>
    </div>
  );
}

function StatusBadge({ status, colorMap }: { status: string; colorMap?: Record<string, string> }) {
  const defaultColors: Record<string, string> = {
    active: "var(--op-success)", open: "var(--op-accent)", closed: "var(--op-muted)",
    won: "var(--op-success)", lost: "var(--op-danger)", draft: "var(--op-muted)",
    paid: "var(--op-success)", overdue: "var(--op-danger)", pending: "var(--op-badge-amber)",
    high: "var(--op-danger)", medium: "var(--op-badge-amber)", low: "var(--op-success)",
    resolved: "var(--op-success)", new: "var(--op-accent)",
  };
  const colors = colorMap ?? defaultColors;
  const color = colors[status.toLowerCase()] ?? "var(--op-muted)";
  return (
    <span style={{
      display: "inline-block",
      padding: "2px 8px", borderRadius: "9999px",
      fontSize: "0.7rem", fontWeight: 600,
      background: color + "20", color,
      textTransform: "capitalize",
    }}>
      {status}
    </span>
  );
}

// ── Tab Panels ─────────────────────────────────────────────────────────────────

function ContactsTab({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = {};
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const { data: contacts = [], isLoading } = useQuery<Contact[]>({
    queryKey: ["account-contacts", accountId],
    queryFn: async () => {
      const res = await fetch(`/api/crm/accounts/${accountId}/contacts`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
            {[t("common.name", "Name"), t("common.title", "Title"), t("common.email", "Email"), t("common.lastContacted", "Last Contacted")].map(h => (
              <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted, var(--op-muted))", textTransform: "uppercase", letterSpacing: "0.05em" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading
            ? [1, 2, 3].map(i => <SkeletonRow key={i} cols={4} />)
            : contacts.length === 0
              ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState icon="CNT" title={t("crm.noContacts", "No contacts")} subtitle={t("crm.noContactsLinked", "No contacts linked to this account yet.")} />
                  </td>
                </tr>
              )
              : contacts.map(c => (
                <tr key={c.id} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 500 }}>
                    {c.firstName} {c.lastName}
                  </td>
                  <td style={{ padding: "0.75rem 1rem", color: "var(--op-text-muted, var(--op-muted))", fontSize: "0.875rem" }}>
                    {c.title ?? "—"}
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem" }}>
                    {c.email ? <a href={`mailto:${c.email}`} style={{ color: "var(--op-accent)" }}>{c.email}</a> : "—"}
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-text-muted, var(--op-muted))" }}>
                    {fmtDate(c.lastContactedAt)}
                  </td>
                </tr>
              ))
          }
        </tbody>
      </table>
    </div>
  );
}

function OpportunitiesTab({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = {};
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const { data: opps = [], isLoading } = useQuery<Opportunity[]>({
    queryKey: ["account-opportunities", accountId],
    queryFn: async () => {
      const res = await fetch(`/api/leads/opportunities?accountId=${accountId}&limit=500`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Opportunity[] | { items?: Opportunity[] };
      const items = Array.isArray(json) ? json : (json.items ?? []);
      return items.map(o => ({ ...o, value: Number(o.estimatedValue ?? 0), amount: Number(o.estimatedValue ?? 0) }));
    },
  });

  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
            {[t("common.name", "Name"), t("common.stage", "Stage"), t("common.amount", "Amount"), t("common.closeDate", "Close Date"), t("common.probability", "Probability")].map(h => (
              <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted, var(--op-muted))", textTransform: "uppercase", letterSpacing: "0.05em" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading
            ? [1, 2, 3].map(i => <SkeletonRow key={i} cols={5} />)
            : opps.length === 0
              ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon="OPP" title={t("crm.noOpportunities", "No opportunities")} subtitle={t("crm.noOpportunitiesLinked", "No opportunities linked to this account yet.")} />
                  </td>
                </tr>
              )
              : opps.map(o => (
                <tr key={o.id} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 500 }}>{o.name}</td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <StatusBadge status={o.stage} />
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 600 }}>{fmt(o.amount ?? o.value)}</td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-text-muted, var(--op-muted))" }}>{fmtDate(o.closeDate)}</td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem" }}>
                    {o.probability != null ? `${o.probability}%` : "—"}
                  </td>
                </tr>
              ))
          }
        </tbody>
      </table>
    </div>
  );
}

function InvoicesTab({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = {};
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const { data: invoices = [], isLoading } = useQuery<Invoice[]>({
    queryKey: ["account-invoices", accountId],
    queryFn: async () => {
      const res = await fetch(`/api/finance/invoices?accountId=${accountId}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
            {[t("crm.invoiceNumber", "Invoice #"), t("common.status", "Status"), t("common.amount", "Amount"), t("common.dueDate", "Due Date"), t("common.issued", "Issued")].map(h => (
              <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted, var(--op-muted))", textTransform: "uppercase", letterSpacing: "0.05em" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading
            ? [1, 2, 3].map(i => <SkeletonRow key={i} cols={5} />)
            : invoices.length === 0
              ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon="INV" title={t("crm.noInvoices", "No invoices")} subtitle={t("crm.noInvoicesFound", "No invoices found for this account.")} />
                  </td>
                </tr>
              )
              : invoices.map(inv => (
                <tr key={inv.id} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 500 }}>{inv.invoiceNumber ?? "—"}</td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <StatusBadge status={inv.status} />
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 600 }}>{fmt(inv.amount)}</td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-text-muted, var(--op-muted))" }}>{fmtDate(inv.dueDate)}</td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-text-muted, var(--op-muted))" }}>{fmtDate(inv.issuedAt)}</td>
                </tr>
              ))
          }
        </tbody>
      </table>
    </div>
  );
}

function TicketsTab({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = {};
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const { data: tickets = [], isLoading } = useQuery<Ticket[]>({
    queryKey: ["account-tickets", accountId],
    queryFn: async () => {
      const res = await fetch(`/api/tickets?accountId=${accountId}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
            {[t("common.subject", "Subject"), t("common.status", "Status"), t("common.priority", "Priority"), t("common.created", "Created")].map(h => (
              <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted, var(--op-muted))", textTransform: "uppercase", letterSpacing: "0.05em" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading
            ? [1, 2, 3].map(i => <SkeletonRow key={i} cols={4} />)
            : tickets.length === 0
              ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState icon="TKT" title={t("crm.noTickets", "No tickets")} subtitle={t("crm.noTicketsForAccount", "No support tickets for this account.")} />
                  </td>
                </tr>
              )
              : tickets.map(t => (
                <tr key={t.id} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                  <td style={{ padding: "0.75rem 1rem", fontWeight: 500 }}>{t.subject}</td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <StatusBadge status={t.status} />
                  </td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <StatusBadge status={t.priority} colorMap={{ high: "var(--op-danger)", medium: "var(--op-badge-amber)", low: "var(--op-success)" }} />
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-text-muted, var(--op-muted))" }}>{fmtDate(t.createdAt)}</td>
                </tr>
              ))
          }
        </tbody>
      </table>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

function useTabs() {
  const { t } = useTranslation();
  return [
    { id: "contacts",      label: t("crm.contacts", "Contacts"),      icon: "CNT" },
    { id: "opportunities", label: t("crm.opportunities", "Opportunities"),  icon: "OPP" },
    { id: "invoices",      label: t("crm.invoices", "Invoices"),       icon: "INV" },
    { id: "tickets",       label: t("crm.tickets", "Tickets"),        icon: "TKT" },
  ] as const;
}

type TabId = "contacts" | "opportunities" | "invoices" | "tickets";

interface Account360TabsProps {
  accountId: string;
  initialTab?: TabId;
}

export function Account360Tabs({ accountId, initialTab = "contacts" }: Account360TabsProps) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const tabs = useTabs();

  return (
    <div>
      {/* Tab bar */}
      <div style={{
        display: "flex", gap: 0,
        borderBottom: "1px solid var(--op-border, var(--op-gray-200))",
        marginBottom: 0,
        overflowX: "auto",
      }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "0.625rem 1rem",
              fontSize: "0.875rem", fontWeight: activeTab === tab.id ? 600 : 400,
              color: activeTab === tab.id ? "var(--op-accent)" : "var(--op-text-muted, var(--op-muted))",
              background: "transparent", border: "none", cursor: "pointer",
              borderBottom: activeTab === tab.id ? "2px solid var(--op-accent)" : "2px solid transparent",
              marginBottom: -1,
              whiteSpace: "nowrap",
              transition: "all 0.15s",
            }}
          >
            <span>{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div style={{ paddingTop: "1rem" }}>
        {activeTab === "contacts"      && <ContactsTab accountId={accountId} />}
        {activeTab === "opportunities" && <OpportunitiesTab accountId={accountId} />}
        {activeTab === "invoices"      && <InvoicesTab accountId={accountId} />}
        {activeTab === "tickets"       && <TicketsTab accountId={accountId} />}
      </div>
    </div>
  );
}