/**
 * WidgetContainer — Enterprise-grade data + RBAC layer.
 *
 * Architecture:
 * - Pure data/RBAC layer; no card chrome (owned by Dashboard.tsx WidgetCard)
 * - Supports composite widgets: multiple sub-panels in one container
 * - Smart retry with exponential backoff
 * - Stale-while-revalidate with visual indicator
 * - RBAC: roles, permissions, module-scoped roles
 * - Error boundary with graceful degradation
 */
import React, { useCallback, useRef, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@shared/contexts/AuthContext";
import { Lock, RefreshCw, AlertTriangle, Wifi } from "lucide-react";
import type { WidgetDefinition, WidgetLayout } from "@shared/lib/widgetRegistry";
import { WidgetSkeleton } from "./WidgetSkeleton";
import { WidgetError } from "./WidgetError";

// ── Error Boundary ────────────────────────────────────────────────────────────
interface EBState { hasError: boolean; errorMsg?: string }
class WidgetErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  EBState
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(e: Error): EBState {
    return { hasError: true, errorMsg: e.message };
  }
  componentDidCatch(e: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("[Widget]", e, info.componentStack);
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

// ── Permission Denied ─────────────────────────────────────────────────────────
function PermissionDenied() {
  const { t } = useTranslation("dashboard");
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", height: "100%", gap: 10,
      color: "var(--op-muted)", padding: "24px 16px", textAlign: "center" }}>
      <div style={{
        width: 40, height: 40, borderRadius: "50%",
        background: "var(--op-bg, var(--op-bg))",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Lock size={18} strokeWidth={1.5} />
      </div>
      <span style={{ fontSize: 12, color: "var(--op-muted)", maxWidth: 160, lineHeight: 1.5 }}>
        {t("permissionDenied", "No permission to view this widget.")}
      </span>
    </div>
  );
}

// ── Stale indicator ───────────────────────────────────────────────────────────
function StaleIndicator({ isRefetching }: { isRefetching: boolean }) {
  const { t } = useTranslation("widgets");
  if (!isRefetching) return null;
  return (
    <div style={{
      position: "absolute", top: 6, right: 6, zIndex: 10,
      display: "flex", alignItems: "center", gap: 4,
      background: "rgba(255,255,255,0.9)", borderRadius: 999,
      padding: "2px 8px", fontSize: 10, color: "var(--op-muted)",
      boxShadow: "0 1px 4px rgba(0,0,0,0.08)" }}>
      <RefreshCw size={10} style={{ animation: "spin 1s linear infinite" }} />
      {t("updating", "Updating")}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────
function EmptyState({ title }: { title: string }) {
  const { t } = useTranslation("widgets");
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", height: "100%", gap: 8,
      color: "var(--op-muted)", padding: "16px" }}>
      <div style={{
        width: 36, height: 36, borderRadius: "50%",
        background: "var(--op-bg, var(--op-bg))",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Wifi size={16} strokeWidth={1.5} style={{ opacity: 0.4 }} />
      </div>
      <span style={{ fontSize: 11, textAlign: "center", maxWidth: 140, lineHeight: 1.5 }}>
        {t("noData", "No data available for {{title}}", { title })}
      </span>
    </div>
  );
}

// ── Network error state ───────────────────────────────────────────────────────
function NetworkError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("widgets");
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", height: "100%", gap: 10,
      padding: "16px", textAlign: "center" }}>
      <div style={{
        width: 40, height: 40, borderRadius: "50%",
        background: "var(--op-danger-bg)",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <AlertTriangle size={18} color="var(--op-danger)" strokeWidth={1.5} />
      </div>
      <span style={{ fontSize: 11, color: "var(--op-gray-500)", maxWidth: 160, lineHeight: 1.5 }}>
        {t("failedToLoadData", "Failed to load data")}
      </span>
      <button
        type="button"
        onClick={onRetry}
        style={{
          fontSize: 11, fontWeight: 600, color: "var(--op-accent)",
          background: "transparent", border: "1px solid var(--op-accent)",
          borderRadius: 6, padding: "4px 12px", cursor: "pointer" }}
      >
        {t("retry", "Retry")}
      </button>
    </div>
  );
}

// ── Main WidgetContainer ──────────────────────────────────────────────────────
export interface WidgetContainerProps {
  layout: WidgetLayout;
  def: WidgetDefinition;
  isEditing?: boolean;
  isDashboardContext?: boolean;
  prefetchedData?: { data: unknown; isLoading: boolean; error: Error | null };
}

export function WidgetContainer({
  layout,
  def,
  isEditing: _isEditing,
  isDashboardContext,
  prefetchedData }: WidgetContainerProps) {
  const { user } = useAuth();
  const { t: tDashboard } = useTranslation("dashboard");
  const { i18n } = useTranslation();
  const tenantId = user?.tenantId ?? "";

  // ── RBAC ──────────────────────────────────────────────────────────────────
  const isAdmin = user?.role === "admin";
  const hasModuleRole = (() => {
    if (isAdmin || !def.requiredModuleRole) return true;
    const { module, roles } = def.requiredModuleRole;
    const role = user?.moduleRoles?.[module] ?? user?.role ?? "";
    return roles.includes(role);
  })();
  const permissionDenied = !hasModuleRole;

  // ── Data fetching ─────────────────────────────────────────────────────────
  // The internal query shares its queryKey with the Dashboard batch
  // `useQueries`, so React Query dedupes both observers onto a single network
  // request. It is only disabled while a prefetched result already carries
  // data; if the batch query is still pending (data: undefined), the widget's
  // own observer stays enabled so it can recover independently instead of
  // rendering the empty state forever.
  const { data, isLoading, isPending, error, refetch, isRefetching } = useQuery({
    queryKey: ["widget", def.widgetId, tenantId, i18n.language],
    queryFn: () => def.fetchFn(tenantId, i18n),
    staleTime: 60_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    enabled: !!user && !permissionDenied && !(prefetchedData && prefetchedData.data !== undefined) });

  const handleRetry = useCallback(() => { void refetch(); }, [refetch]);

  // ── Track container size for responsive chart re-renders ─────
  const containerRef = useRef<HTMLDivElement>(null);
  const [resizeKey, setResizeKey] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setResizeKey(k => k + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A prefetched result only shadows the internal query when it has real data.
  // Otherwise fall back to the widget's own observer so a pending batch query
  // (isLoading false on the very first render) cannot flip the widget into the
  // empty state before its fetch resolves.
  const hasPrefetchedData = !!prefetchedData && prefetchedData.data !== undefined;
  const resolvedData = hasPrefetchedData ? prefetchedData.data : data;
  const resolvedIsLoading = hasPrefetchedData ? prefetchedData.isLoading : (isLoading || isPending);
  const resolvedError = hasPrefetchedData ? prefetchedData.error : (error as Error | null);

  // ── Permission denied ─────────────────────────────────────────────────────
  if (permissionDenied) {
    if (!isDashboardContext) return null;
    return <PermissionDenied />;
  }

  // ── 403 ───────────────────────────────────────────────────────────────────
  const is403 =
    resolvedError != null &&
    (resolvedError as Error & { status?: number }).status === 403;
  if (is403) {
    if (!isDashboardContext) return null;
    return <PermissionDenied />;
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (resolvedIsLoading) {
    return <WidgetSkeleton w={layout.w} h={layout.h} />;
  }

  // ── Error ─────────────────────────────────────────────────────────────────
  if (resolvedError && !resolvedData) {
    return (
      <WidgetErrorBoundary
        fallback={<NetworkError onRetry={handleRetry} />}
      >
        <WidgetError
          message={resolvedError.message}
          onRetry={handleRetry}
        />
      </WidgetErrorBoundary>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const fallback = (
    <NetworkError onRetry={handleRetry} />
  );

  // Show empty state when data is null/undefined/empty array and not loading
  const isEmpty =
    !resolvedIsLoading &&
    !resolvedError &&
    (resolvedData === null ||
      resolvedData === undefined ||
      (Array.isArray(resolvedData) && (resolvedData as unknown[]).length === 0));

  if (isEmpty) {
    return <EmptyState title={tDashboard("widget.loading", def.title)} />;
  }

  return (
    <WidgetErrorBoundary fallback={fallback}>
      <div ref={containerRef} style={{ position: "relative", height: "100%", width: "100%", minHeight: 0, minWidth: 0 }}>
        <StaleIndicator isRefetching={isRefetching} />
        <div style={{ position: "absolute", inset: 0 }}>
          <def.RenderComponent key={resizeKey}
            data={resolvedData}
            isLoading={resolvedIsLoading}
            error={resolvedError}
          />
        </div>
      </div>
    </WidgetErrorBoundary>
  );
}