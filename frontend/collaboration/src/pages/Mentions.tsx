import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";
import { EmptyState } from "../../../shared/components/feedback/EmptyState";

interface Mention {
  id: string;
  entityType: string;
  entityId: string;
  entityTitle?: string;
  mentionedBy?: string;
  mentionedByName?: string;
  context?: string;
  isRead: boolean;
  createdAt: string;
}

export default function Mentions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMentions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/api/collaboration/mentions?status=unread");
      const items = Array.isArray(data) ? data : data?.items ?? data?.mentions ?? [];
      setMentions(items);
    } catch {
      setError(t("collab.loadError", "Failed to load mentions"));
      setMentions([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { fetchMentions(); }, [fetchMentions]);

  const markAllRead = async () => {
    try {
      await api.patch("/api/collaboration/mentions/read-all");
      setMentions(prev => prev.map(m => ({ ...m, isRead: true })));
    } catch { /* ignore */ }
  };

  const navigateToEntity = (mention: Mention) => {
    const routeMap: Record<string, string> = {
      account: "/crm/accounts/",
      contact: "/crm/contacts/",
      ticket: "/tickets/list/",
      opportunity: "/leads/opportunities/",
      deal: "/crm/pipeline/",
      article: "/knowledge/articles/",
      project: "/projects/list/",
    };
    const prefix = routeMap[mention.entityType] ?? "/";
    navigate(`${prefix}${mention.entityId}`);
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    } catch { return ""; }
  };

  return (
    <div className="op-page" style={{ maxWidth: 800, margin: "0 auto" }}>
      <div className="op-page-header">
        <h1 className="op-page-title">{t("collab.mentions", "My Mentions")}</h1>
        {mentions.length > 0 && (
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={markAllRead}>
            {t("collab.markAllRead", "Mark all read")}
          </button>
        )}
      </div>

      {loading ? (
        <div className="op-stack" style={{ gap: "var(--op-space-3)" }}>
          {[1, 2, 3].map(i => (
            <div key={i} className="op-skeleton" style={{ height: 64 }} />
          ))}
        </div>
      ) : error ? (
        <div className="op-alert op-alert--danger">{error}</div>
      ) : mentions.length === 0 ? (
        <EmptyState
          title={t("collab.noMentions", "No mentions")}
          description={t("collab.noMentionsDesc", "You haven't been @mentioned anywhere yet.")}
        />
      ) : (
        <div className="op-stack" style={{ gap: "var(--op-space-2)" }}>
          {mentions.map(mention => (
            <div
              key={mention.id}
              onClick={() => navigateToEntity(mention)}
              className="op-card op-card--pad-sm op-card--hover"
              style={{
                display: "flex",
                gap: "var(--op-space-3)",
                background: mention.isRead ? "var(--op-surface)" : "var(--op-accent-lt)",
              }}
            >
              <div className="activity-avatar" style={{ borderRadius: "50%", width: 36, height: 36 }}>
                @
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="op-inline op-inline--align-center" style={{ gap: "var(--op-space-2)", marginBottom: "var(--op-space-1)" }}>
                  <span style={{ fontWeight: mention.isRead ? 400 : 600, fontSize: "var(--op-text-sm)" }}>
                    {mention.mentionedByName || mention.mentionedBy}
                  </span>
                  {!mention.isRead && (
                    <span className="op-badge op-badge--primary op-badge--sm" style={{ width: 6, height: 6, padding: 0, borderRadius: "50%" }} />
                  )}
                </div>
                <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {mention.entityTitle || `${mention.entityType} #${mention.entityId}`}
                </div>
                <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginTop: "var(--op-space-1)" }}>
                  {formatDate(mention.createdAt)}
                </div>
              </div>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="op-inline op-inline--align-center" style={{ flexShrink: 0, color: "var(--op-muted)" }}>
                <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}