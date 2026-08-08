import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { useActivity } from "../hooks";

const MODULE_OPTIONS = [
  { value: "", labelKey: "collaboration.activityFeedModulesAll", fallback: "All Modules" },
  { value: "lead", labelKey: "collaboration.activityFeedModulesLead", fallback: "Leads" },
  { value: "opportunity", labelKey: "collaboration.activityFeedModulesOpportunity", fallback: "Opportunities" },
  { value: "quotation", labelKey: "collaboration.activityFeedModulesQuotation", fallback: "Quotations" },
  { value: "project", labelKey: "collaboration.activityFeedModulesProject", fallback: "Projects" },
  { value: "ticket", labelKey: "collaboration.activityFeedModulesTicket", fallback: "Tickets" },
  { value: "knowledge", labelKey: "collaboration.activityFeedModulesKnowledge", fallback: "Knowledge" },
  { value: "presales", labelKey: "collaboration.activityFeedModulesPresales", fallback: "Presales" },
  { value: "marketing", labelKey: "collaboration.activityFeedModulesMarketing", fallback: "Marketing" },
  { value: "commerce", labelKey: "collaboration.activityFeedModulesCommerce", fallback: "Commerce" },
  { value: "service", labelKey: "collaboration.activityFeedModulesService", fallback: "Service" },
  { value: "finance", labelKey: "collaboration.activityFeedModulesFinance", fallback: "Finance" },
  { value: "hr", labelKey: "collaboration.activityFeedModulesHr", fallback: "HR" },
  { value: "procurement", labelKey: "collaboration.activityFeedModulesProcurement", fallback: "Procurement" },
  { value: "mrp", labelKey: "collaboration.activityFeedModulesMrp", fallback: "MRP" },
  { value: "compliance", labelKey: "collaboration.activityFeedModulesCompliance", fallback: "Compliance" },
  { value: "user", labelKey: "collaboration.activityFeedModulesUser", fallback: "Users" },
] as const;

function entityLabel(entityType: string, t: (key: string, fallback: string) => string): string {
  const found = MODULE_OPTIONS.find((m) => m.value === entityType);
  return found ? t(found.labelKey, found.fallback) : entityType;
}

interface ActivityItem {
  id?: string | number;
  actorName?: string;
  userName?: string;
  action?: string;
  summary?: string;
  entityType?: string;
  entityName?: string;
  createdAt?: string;
  timestamp?: string;
}

export default function ActivityFeed() {
  const { t } = useTranslation();
  const [moduleFilter, setModuleFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const params = useMemo(() => {
    const p: Record<string, string> = { limit: "100" };
    if (moduleFilter) p.entityType = moduleFilter;
    if (userFilter) p.actorName = userFilter;
    if (dateFrom) p.from = dateFrom;
    if (dateTo) p.to = dateTo;
    return p;
  }, [moduleFilter, userFilter, dateFrom, dateTo]);

  const { data, isLoading } = useActivity(params);
  const activityResponse = data as { activities?: ActivityItem[] } | ActivityItem[] | undefined;
  const activities: ActivityItem[] = Array.isArray(activityResponse)
    ? activityResponse
    : (activityResponse?.activities ?? []);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('collaboration.activityFeed')}</h1>
          <p className="op-page-subtitle">{t("collaboration.activityFeedSubtitle", "Track all changes across the platform.")}</p>
        </div>
      </div>

      <div className="op-card op-card--pad-md">
        <div className="op-filter-bar">
          <div className="op-form-field">
            <label className="op-form-field__label">
              {t("collaboration.activityFeedFilterModule", "Module")}
            </label>
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="op-select"
              aria-label={t("collaboration.activityFeedAriaFilterByModule", "Filter by module")}
            >
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey, opt.fallback)}
                </option>
              ))}
            </select>
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label">
              {t("collaboration.activityFeedFilterUser", "User")}
            </label>
            <input
              type="text"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              placeholder={t("collaboration.activityFeedUserPlaceholder", "Filter by user...")}
              className="op-input"
              aria-label={t("collaboration.activityFeedAriaFilterByUser", "Filter by user")}
            />
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label">
              {t("collaboration.activityFeedFilterFrom", "From")}
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="op-input"
              aria-label={t("collaboration.activityFeedAriaFilterFromDate", "Filter from date")}
            />
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label">
              {t("collaboration.activityFeedFilterTo", "To")}
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="op-input"
              aria-label={t("collaboration.activityFeedAriaFilterToDate", "Filter to date")}
            />
          </div>

          {(moduleFilter || userFilter || dateFrom || dateTo) && (
            <button
              onClick={() => {
                setModuleFilter("");
                setUserFilter("");
                setDateFrom("");
                setDateTo("");
              }}
              className="op-btn op-btn--ghost op-btn--sm"
            >
              {t("collaboration.activityFeedClearFilters", "Clear filters")}
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner op-spinner--md" role="status" aria-label={t("common.loading", "Loading...")} />
      ) : (
        <div className={activities.length === 0 ? "op-card op-card--pad-md" : "op-card op-card--pad-none"}>
          {activities.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
              {t("collaboration.activityFeedEmpty", "No activity found.")}
            </p>
          ) : (
            <div className="activity-feed">
              {activities.map((a, i) => (
                <div key={String(a.id ?? i)} className="activity-item">
                  <div className="activity-avatar">
                    {String(a.actorName ?? a.userName ?? t("collaboration.activityFeedDefaultInitial", "U"))
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                  <div className="activity-content">
                    <p className="activity-text">
                      <strong>{String(a.actorName ?? a.userName ?? t("collaboration.activityFeedDefaultUser", "User"))}</strong>{" "}
                      {String(
                        a.summary ??
                          `${String(a.action ?? t("collaboration.activityFeedDefaultAction", "acted on"))} ${String(a.entityName ?? a.entityType ?? t("collaboration.activityFeedDefaultEntity", "item"))}`,
                      )}
                      {a.entityType ? (
                        <span style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>
                          {" "}
                          · {entityLabel(String(a.entityType), t)}
                        </span>
                      ) : null}
                    </p>
                    <p className="activity-time">
                      {a.createdAt ?? a.timestamp
                        ? format(
                            new Date(String(a.createdAt ?? a.timestamp)),
                            "MMM d, yyyy · h:mm a",
                          )
                        : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}