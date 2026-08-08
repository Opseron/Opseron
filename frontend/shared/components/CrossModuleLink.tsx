import React from "react";
import { Link } from "react-router-dom";

export type CrossModuleType =
  | "lead"
  | "opportunity"
  | "account"
  | "contact"
  | "quotation"
  | "order"
  | "project"
  | "ticket"
  | "invoice"
  | "service-order"
  | "employee"
  | "vendor"
  | "sku"
  | "catalog-sku";

export interface CrossModuleLinkProps {
  module: CrossModuleType;
  id: string;
  label: string;
  status?: string;
}

type StyleConfig = { color: string; bg: string; basePath: string };

const MODULE_STYLE: Record<Exclude<CrossModuleType, "catalog-sku">, StyleConfig> = {
  lead:           { color: "var(--op-badge-purple)", bg: "var(--op-badge-purple-bg)", basePath: "/leads/list" },
  opportunity:    { color: "var(--op-accent)", bg: "var(--op-badge-blue-bg)", basePath: "/leads/opportunities" },
  account:        { color: "var(--op-accent-dk)", bg: "var(--op-badge-blue-bg)", basePath: "/crm/accounts" },
  contact:        { color: "var(--op-badge-green)", bg: "var(--op-badge-green-bg)", basePath: "/crm/contacts" },
  quotation:      { color: "var(--op-badge-amber)", bg: "var(--op-badge-amber-bg)", basePath: "/quotations/list" },
  order:          { color: "var(--op-badge-green)", bg: "var(--op-badge-green-bg)", basePath: "/commerce/orders" },
  project:        { color: "var(--op-badge-blue)", bg: "var(--op-badge-blue-bg)", basePath: "/projects/list" },
  ticket:         { color: "var(--op-badge-red)", bg: "var(--op-badge-red-bg)", basePath: "/tickets/list" },
  invoice:        { color: "var(--op-chart-7)", bg: "var(--op-badge-green-bg)", basePath: "/finance/invoices" },
  "service-order":{ color: "var(--op-chart-3)", bg: "var(--op-badge-purple-bg)", basePath: "/service/list" },
  employee:       { color: "var(--op-warning)", bg: "var(--op-badge-amber-bg)", basePath: "/hr/employees" },
  vendor:         { color: "var(--op-secondary)", bg: "var(--op-gray-50)", basePath: "/vendors/list" },
  sku:            { color: "var(--op-info)", bg: "var(--op-badge-blue-bg)", basePath: "/catalog/skus" } };

function normalizedModule(m: CrossModuleType): Exclude<CrossModuleType, "catalog-sku"> {
  return m === "catalog-sku" ? "sku" : m;
}

function CrossModuleGlyph({ module }: { module: CrossModuleType }) {
  const k = normalizedModule(module);
  const s = { width: 14, height: 14, viewBox: "0 0 24 24" as const, fill: "none" as const, stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (k) {
    case "lead":
      return <svg {...s} aria-hidden><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>;
    case "opportunity":
      return <svg {...s} aria-hidden><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>;
    case "account":
      return <svg {...s} aria-hidden><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>;
    case "contact":
      return <svg {...s} aria-hidden><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
    case "quotation":
      return <svg {...s} aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>;
    case "order":
      return <svg {...s} aria-hidden><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>;
    case "project":
      return <svg {...s} aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>;
    case "ticket":
      return <svg {...s} aria-hidden><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v2z"/><line x1="12" y1="9" x2="12" y2="15"/></svg>;
    case "invoice":
      return <svg {...s} aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>;
    case "service-order":
      return <svg {...s} aria-hidden><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2 2 0 1 1-2.8-2.8l6.9-6.9a6 6 0 0 1 8-8l-3.8 3.8z"/></svg>;
    case "employee":
      return <svg {...s} aria-hidden><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>;
    case "vendor":
      return <svg {...s} aria-hidden><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M8 10h.01M16 10h.01"/></svg>;
    case "sku":
      return <svg {...s} aria-hidden><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>;
    default:
      return <svg {...s} aria-hidden><circle cx="12" cy="12" r="10"/></svg>;
  }
}

export function CrossModuleLink({ module, id, label, status }: CrossModuleLinkProps) {
  const key = normalizedModule(module);
  const config = MODULE_STYLE[key];
  const href = `${config.basePath}/${id}`;

  return (
    <Link
      to={href}
      title={`${key}: ${label}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px 4px 6px",
        borderRadius: 9999,
        background: config.bg,
        border: `1px solid ${config.color}30`,
        textDecoration: "none",
        transition: "box-shadow 0.15s, transform 0.1s",
        maxWidth: 260,
        flexShrink: 0,
        color: config.color }}
      onMouseEnter={e => {
        const el = e.currentTarget as HTMLAnchorElement;
        el.style.boxShadow = `0 2px 8px ${config.color}25`;
        el.style.transform = "translateY(-1px)";
      }}
      onMouseLeave={e => {
        const el = e.currentTarget as HTMLAnchorElement;
        el.style.boxShadow = "none";
        el.style.transform = "translateY(0)";
      }}
    >
      <span style={{ display: "flex", flexShrink: 0 }} aria-hidden="true">
        <CrossModuleGlyph module={module} />
      </span>

      <span style={{
        fontSize: 12,
        fontWeight: 600,
        color: config.color,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        maxWidth: 160,
        fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif' }}>
        {label}
      </span>

      {status && (
        <span style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: config.color,
          opacity: 0.7,
          flexShrink: 0 }}>
          · {status}
        </span>
      )}
    </Link>
  );
}

export default CrossModuleLink;