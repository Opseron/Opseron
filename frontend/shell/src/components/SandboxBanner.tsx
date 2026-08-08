/**
 * SandboxBanner
 *
 * Renders a persistent yellow banner on every page when the current tenant
 * is a sandbox workspace (tenant.is_sandbox === true).
 *
 * Requirement R9.5 — "The Sandbox SHALL be clearly distinguished from the
 * production workspace in the UI with a persistent visual indicator (colored
 * banner) on every page."
 */
import React from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

interface TenantInfo {
  id: string;
  name: string;
  isSandbox?: boolean;
  productionTenantId?: string | null;
}

export function SandboxBanner() {
  const { user } = useAuth();

  const { data: tenantInfo } = useQuery<TenantInfo>({
    queryKey: ["tenant-info", user?.tenantId],
    queryFn: () =>
      api
        .get(`/api/auth/tenants/${user!.tenantId}`)
        .then((r) => r.data as TenantInfo),
    enabled: !!user?.tenantId,
    // Refresh every 5 minutes — sandbox status rarely changes mid-session
    staleTime: 5 * 60 * 1000 });

  if (!tenantInfo?.isSandbox) return null;

  return (
    <div
      role="status"
      aria-label="Sandbox environment indicator"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.5rem",
        padding: "0.375rem 1rem",
        background: "var(--op-warning)",
        color: "var(--op-warning)",
        fontSize: "0.8125rem",
        fontWeight: 700,
        letterSpacing: "0.01em",
        boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
        userSelect: "none" }}
    >
      <SandboxIcon />
      <span>SANDBOX ENVIRONMENT — Changes here do not affect production data</span>
    </div>
  );
}

function SandboxIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path
        d="M8 1L1 5v6l7 4 7-4V5L8 1z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M1 5l7 4m0 0l7-4M8 9v6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}