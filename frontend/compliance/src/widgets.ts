/**
 * Compliance widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "compliance_manager"] as const;
const PERMS = ["compliance:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("compliance", [

  // ── "Are we compliant and audit-ready?" ───────────────────────────────────
  {
    widgetId: "compliance-posture-health",
    module: "compliance", title: "Compliance Posture", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [score, findings, overdue, riskExposure] = await Promise.allSettled([
          api.get("/api/compliance/stats/score", { params: { tenantId } }),
          api.get("/api/compliance/findings", { params: { tenantId, status: "open", limit: 1 } }),
          api.get("/api/compliance/controls/overdue", { params: { tenantId } }),
          api.get("/api/compliance/stats/risk-exposure", { params: { tenantId } }),
        ]);

        const sc = score.status === "fulfilled" ? score.value.data : {};
        const fi = findings.status === "fulfilled" ? findings.value.data : {};
        const ov = overdue.status === "fulfilled" ? overdue.value.data : {};
        const re = riskExposure.status === "fulfilled" ? riskExposure.value.data : {};

        const scoreVal = Number((sc as JsonRow)?.score ?? 0);
        const findingsCount = Number((fi as JsonRow)?.total ?? (fi as JsonRow)?.count ?? 0);
        const overdueCount = Number((ov as JsonRow)?.count ?? (Array.isArray(ov) ? (ov as unknown[]).length : 0));
        const riskLevel = String((re as JsonRow)?.level ?? (re as JsonRow)?.exposure ?? "low");

        const TARGET = 85;
        const status = scoreVal >= TARGET ? "good" : scoreVal >= 70 ? "warning" : "critical";

        const insightSummary = scoreVal >= TARGET
          ? i18n.t("compliance.widgets.postureHealth.summaryGood", "Compliance score {{score}}% — above {{target}}% target. {{findings}} open findings.", { score: scoreVal.toFixed(1), target: TARGET, findings: findingsCount })
          : i18n.t("compliance.widgets.postureHealth.summaryWarning", "Compliance score {{score}}%, {{gap}}% below target. {{overdue}} overdue controls.", { score: scoreVal.toFixed(1), gap: (TARGET - scoreVal).toFixed(1), overdue: overdueCount });

        const findingItems: JsonRow[] = [];
        try {
          const findRes = await api.get("/api/compliance/findings", { params: { tenantId, status: "open", limit: 5 } });
          const d = findRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.findings as JsonRow[] ?? [];
          findingItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("compliance.widgets.postureHealth.question", "Are we compliant and audit-ready?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence: scoreVal > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: `${scoreVal.toFixed(1)}%`,
            unit: " compliance",
            trend: parseFloat((scoreVal - 80).toFixed(1)),
            targetLabel: `Target: ${TARGET}%`,
            previousLabel: `Risk: ${riskLevel.toUpperCase()}`,
            status,
            statusLabel: scoreVal >= TARGET
              ? i18n.t("compliance.widgets.postureHealth.statusGood", "Compliant")
              : scoreVal >= 70
                ? i18n.t("compliance.widgets.postureHealth.statusWarning", "At risk")
                : i18n.t("compliance.widgets.postureHealth.statusCritical", "Non-compliant"),
          },
          secondary: {
            label: "Overdue controls",
            value: String(overdueCount),
            status: overdueCount > 5 ? "critical" : overdueCount > 0 ? "warning" : "good",
          },
          driversLabel: i18n.t("compliance.widgets.postureHealth.driversLabel", "Compliance risk factors"),
          drivers: [
            { label: "Open findings", impact: findingsCount > 10 ? -(findingsCount * 2) : findingsCount > 0 ? -5 : 8, confidence: "high", detail: `${findingsCount} unresolved` },
            { label: "Overdue controls", impact: overdueCount > 0 ? -(overdueCount * 5) : 5, confidence: "high", detail: `${overdueCount} past due` },
          ],
          itemsLabel: i18n.t("compliance.widgets.postureHealth.itemsLabel", "Open findings — resolve to improve score"),
          itemsLimit: 3,
          items: findingItems.map(f => ({
            id: String(f.id ?? ""),
            title: String(f.title ?? f.name ?? `Finding-${String(f.id ?? "").slice(0, 6)}`),
            subtitle: String(f.controlName ?? f.category ?? "—"),
            reason: i18n.t("compliance.widgets.postureHealth.reasonFinding", "{{severity}} severity — open finding", { severity: String(f.severity ?? "open").toUpperCase() }),
            badgeStatus: String(f.severity ?? "") === "high" ? "critical" as const : "warning" as const,
            href: `/compliance/findings/${String(f.id ?? "")}`,
            action: { label: i18n.t("compliance.widgets.postureHealth.actionRemediate", "Remediate"), href: `/compliance/findings/${String(f.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            { label: findingsCount > 0 ? i18n.t("compliance.widgets.postureHealth.actionResolveFindings", "Resolve {{count}} open findings", { count: findingsCount }) : i18n.t("compliance.widgets.postureHealth.actionViewCompliance", "View compliance"), href: "/compliance", variant: "primary" as const },
            { label: i18n.t("compliance.widgets.postureHealth.actionRiskAssessments", "Risk assessments"), href: "/compliance/risk-assessments", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("compliance.widgets.postureHealth.question", "Are we compliant and audit-ready?"),
          insightSummary: i18n.t("compliance.widgets.postureHealth.unableToLoad", "Unable to load compliance data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("compliance.widgets.postureHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are upcoming audits under control?" ──────────────────────────────────
  {
    widgetId: "compliance-audit-readiness",
    module: "compliance", title: "Audit Readiness", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [audits, controls] = await Promise.allSettled([
          api.get("/api/compliance/audits/upcoming", { params: { tenantId, limit: 10 } }),
          api.get("/api/compliance/controls/by-status", { params: { tenantId } }),
        ]);

        const au = audits.status === "fulfilled" ? audits.value.data : {};
        const ct = controls.status === "fulfilled" ? controls.value.data : {};

        const auditItems: JsonRow[] = Array.isArray(au) ? au as JsonRow[] : (au as JsonRow)?.audits as JsonRow[] ?? [];
        const statuses: Array<{ status: string; count: number }> = (ct as JsonRow)?.statuses as Array<{ status: string; count: number }> ?? [];

        const totalControls = statuses.reduce((s, st) => s + st.count, 0);
        const passedControls = statuses.find(s => s.status === "passed")?.count ?? 0;
        const failedControls = statuses.find(s => s.status === "failed")?.count ?? 0;
        const passRate = totalControls > 0 ? Math.round((passedControls / totalControls) * 100) : 0;

        const nextAudit = auditItems[0];
        const daysToAudit = nextAudit?.scheduledDate
          ? Math.ceil((new Date(String(nextAudit.scheduledDate)).getTime() - Date.now()) / 86400000)
          : null;

        const status = passRate >= 90 ? "good" : passRate >= 70 ? "warning" : "critical";

        const insightSummary = daysToAudit !== null
          ? passRate >= 90
            ? i18n.t("compliance.widgets.auditReadiness.summaryGood", "Next audit in {{days}}d. {{rate}}% controls passing — well prepared.", { days: daysToAudit, rate: passRate })
            : i18n.t("compliance.widgets.auditReadiness.summaryWarning", "Next audit in {{days}}d but only {{rate}}% controls passing. {{failed}} controls need remediation.", { days: daysToAudit, rate: passRate, failed: failedControls })
          : i18n.t("compliance.widgets.auditReadiness.summaryNoAudit", "{{rate}}% of {{total}} controls passing. {{failed}} failed controls need attention.", { rate: passRate, total: totalControls, failed: failedControls });

        return {
          question: i18n.t("compliance.widgets.auditReadiness.question", "Are upcoming audits under control?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence: totalControls > 10 ? "high" : "medium",
          dataFreshness: "Updated now",
          metric: {
            value: `${passRate}%`,
            unit: " controls passing",
            trend: parseFloat((passRate - 85).toFixed(1)),
            targetLabel: `Target: 90%`,
            previousLabel: daysToAudit !== null ? `Next audit: ${daysToAudit}d` : `${auditItems.length} upcoming`,
            status,
            statusLabel: passRate >= 90
              ? i18n.t("compliance.widgets.auditReadiness.statusGood", "Audit ready")
              : passRate >= 70
                ? i18n.t("compliance.widgets.auditReadiness.statusWarning", "Needs work")
                : i18n.t("compliance.widgets.auditReadiness.statusCritical", "Not ready"),
          },
          secondary: {
            label: "Failed controls",
            value: String(failedControls),
            status: failedControls > 5 ? "critical" : failedControls > 0 ? "warning" : "good",
          },
          driversLabel: i18n.t("compliance.widgets.auditReadiness.driversLabel", "Audit readiness factors"),
          drivers: [
            { label: "Control pass rate", impact: parseFloat((passRate - 85).toFixed(1)), confidence: "high", detail: `${passRate}% passing` },
            { label: "Failed controls", impact: failedControls > 0 ? -(failedControls * 3) : 5, confidence: "high", detail: `${failedControls} failed` },
          ],
          itemsLabel: i18n.t("compliance.widgets.auditReadiness.itemsLabel", "Upcoming audits"),
          itemsLimit: 3,
          items: auditItems.slice(0, 5).map(a => {
            const days = a.scheduledDate ? Math.ceil((new Date(String(a.scheduledDate)).getTime() - Date.now()) / 86400000) : null;
            return {
              id: String(a.id ?? ""),
              title: String(a.name ?? a.title ?? `Audit-${String(a.id ?? "").slice(0, 6)}`),
              subtitle: a.scheduledDate ? new Date(String(a.scheduledDate)).toLocaleDateString() : "—",
              reason: days !== null
                ? days <= 7
                  ? i18n.t("compliance.widgets.auditReadiness.reasonUrgent", "In {{days}}d — urgent prep needed", { days })
                  : i18n.t("compliance.widgets.auditReadiness.reasonScheduled", "In {{days}}d", { days })
                : i18n.t("compliance.widgets.auditReadiness.reasonScheduledGeneric", "Scheduled"),
              badgeStatus: days !== null && days <= 7 ? "warning" as const : "neutral" as const,
              href: `/compliance/audits/${String(a.id ?? "")}`,
            };
          }),
          actions: [
            { label: failedControls > 0 ? i18n.t("compliance.widgets.auditReadiness.actionFixControls", "Fix {{count}} failed controls", { count: failedControls }) : i18n.t("compliance.widgets.auditReadiness.actionViewAudits", "View audits"), href: "/compliance/audits", variant: "primary" as const },
            { label: i18n.t("compliance.widgets.auditReadiness.actionControlLibrary", "Control library"), href: "/compliance/controls", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("compliance.widgets.auditReadiness.question", "Are upcoming audits under control?"),
          insightSummary: i18n.t("compliance.widgets.auditReadiness.unableToLoad", "Unable to load audit data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("compliance.widgets.auditReadiness.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
