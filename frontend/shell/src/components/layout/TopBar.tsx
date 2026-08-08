import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";
import { resolveNotificationRoute } from "@shared/lib/resolveNotificationRoute";
import type { AuthUser } from "@shared/contexts/AuthContext";
import { GlobalSearch } from "../topbar/GlobalSearch";
import { AppLauncher } from "@shared/components/layout/AppLauncher";
import { CopilotPanel } from "@shared/components/CopilotPanel";
import { useBranch } from "../../contexts/BranchContext";
import { useSubdomain } from "../../contexts/SubdomainContext";

const C = {
  navy:     "var(--op-brand)",
  brand:    "var(--op-accent)",
  brandDk:  "var(--op-accent-dk)",
  brandLt:  "var(--op-accent-lt)",
  white:    "var(--op-white)",
  border:   "var(--op-border)",
  bg:       "var(--op-bg)",
  muted:    "var(--op-muted)",
  text:     "var(--op-text)",
  textSub:  "var(--op-secondary)",
  danger:   "var(--op-danger)",
  warning:  "var(--op-warning)",
  purple:   "var(--op-muted)",
  aiPurple: "rgba(139, 92, 246, 1)" };

// ── Permission helpers ────────────────────────────────────────────────────────
function hasWritePermission(permissions: string[] | undefined): boolean {
  return (permissions ?? []).some(p => p.endsWith(":write") || p.endsWith(":create"));
}

// ── TopBarProps ───────────────────────────────────────────────────────────────
export interface TopBarProps {
  user: AuthUser;
  notificationCount: number;
  onLogout: () => void;
  createActionsEnabled: boolean;
  isMainApp?: boolean;
}


// ── NotificationBell sub-component ────────────────────────────────────────────
type Notif = { id: string; title: string; message?: string; type?: string; isRead?: boolean; createdAt?: string; resourceType?: string; resourceId?: string; routingUrl?: string; tags?: string[] };

const resolveNotifUrl = (n: Notif): string | null => resolveNotificationRoute(n);

function NotificationBell({ count }: { count: number }) {
  const { t } = useTranslation(["topbar", "notifications"]);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const fetchNotifs = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/api/notifications");
      const raw = Array.isArray(data) ? data : data?.notifications;
      setNotifs(Array.isArray(raw) ? raw.slice(0, 8) : []);
    } catch { setNotifs([]); } finally { setLoading(false); }
  };

  const markRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try { await api.put(`/api/notifications/${id}/read`); } catch { /* ignore */ }
    setNotifs(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
  };

  const markAllRead = async () => {
    try { await api.patch("/api/notifications/read-all"); } catch { /* ignore */ }
    setNotifs(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  const handleOpen = () => {
    setOpen(o => {
      if (!o) fetchNotifs();
      return !o;
    });
  };

  const unread = notifs.filter(n => !n.isRead).length;
  const displayNotifs = React.useMemo(() => {
    const groups = new Map<string, Notif[]>();
    for (const n of notifs) {
      const key = `${n.type ?? ""}:${n.resourceId ?? ""}`;
      const list = groups.get(key) ?? [];
      list.push(n);
      groups.set(key, list);
    }
    const rows: Array<Notif & { groupCount?: number }> = [];
    for (const [, list] of groups) {
      const sorted = [...list].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
      const latest = sorted[0]!;
      const grouped = sorted.filter((n) => {
        const latestAt = new Date(latest.createdAt ?? 0).getTime();
        const createdAt = new Date(n.createdAt ?? 0).getTime();
        return latestAt - createdAt <= 24 * 60 * 60 * 1000;
      });
      rows.push(grouped.length >= 2 ? { ...latest, groupCount: grouped.length } : latest);
    }
    return rows.sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
  }, [notifs]);

  // SVG icon by notification type — no emojis
  function NotifTypeIcon({ type }: { type: string }) {
    const t = String(type).toLowerCase();
    const color = t.includes("breach") || t.includes("error") ? C.danger
      : t.includes("warning") ? C.warning
      : t.includes("mention") ? C.purple
      : t.includes("system") ? C.muted
      : C.brand;
    const path = t.includes("ticket") || t.includes("breach") || t.includes("warning")
      ? <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill={color}/>
      : t.includes("mention")
      ? <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10h5v-2h-5c-4.34 0-8-3.66-8-8s3.66-8 8-8 8 3.66 8 8v1.43c0 .79-.71 1.57-1.5 1.57s-1.5-.78-1.5-1.57V12c0-2.76-2.24-5-5-5s-5 2.24-5 5 2.24 5 5 5c1.38 0 2.64-.56 3.54-1.47.65.89 1.77 1.47 2.96 1.47 1.97 0 3.5-1.6 3.5-3.57V12c0-5.52-4.48-10-10-10zm0 13c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z" fill={color}/>
      : t.includes("system") || t.includes("announcement")
      ? <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill={color}/>
      : <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z" fill={color}/>;
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        {path}
      </svg>
    );
  }

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        aria-label={count > 0 ? t("notificationsAriaUnread", { count }) : t("notificationsAria")}
        aria-expanded={open}
        onClick={handleOpen}
        className="topbar-icon-btn"
        data-testid="notification-bell"
        data-track-feature="notification-bell"
        data-track-module="notifications"
      >
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
          <path d="M8 1a5 5 0 0 1 5 5v3l1.5 2H1.5L3 9V6a5 5 0 0 1 5-5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
          <path d="M6.5 13a1.5 1.5 0 0 0 3 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
        {count > 0 && (
          <span style={{
            position: "absolute", top: "2px", right: "2px",
            background: C.danger, color: C.white,
            borderRadius: "9999px", minWidth: "1rem", height: "1rem",
            fontSize: "0.5625rem", fontWeight: 700,
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "0 3px", border: `1.5px solid ${C.white}`, lineHeight: 1 }}>
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 8px)", right: 0,
          width: "380px", background: "var(--op-white, #FFFFFF)",
          border: `1px solid ${C.border}`, borderRadius: "12px",
          boxShadow: "0 12px 32px rgba(0,0,0,0.14)", zIndex: 1000,
          overflow: "hidden" }}>
          {/* header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", borderBottom: `1px solid ${C.border}`, background: "var(--op-white, #FFFFFF)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill={C.navy}/>
              </svg>
              <span style={{ fontSize: 13, fontWeight: 700, color: C.navy }}>{t("notifications")}</span>
              {unread > 0 && (
                <span style={{ background: C.danger, color: "var(--op-text-inverse)", borderRadius: 99, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>{unread}</span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {unread > 0 && (
                <button onClick={markAllRead} style={{ fontSize: 12, color: C.brand, background: "none", border: "none", cursor: "pointer", fontWeight: 600, padding: "3px 8px", borderRadius: 6, transition: "background 0.1s" }}
                  onMouseEnter={e => (e.currentTarget.style.background = C.brandLt)}
                  onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                  {t("markAllRead")}
                </button>
              )}
              <button onClick={() => { setOpen(false); navigate("/notifications"); }} style={{ fontSize: 12, color: C.brand, background: "none", border: "none", cursor: "pointer", fontWeight: 600, padding: "3px 8px", borderRadius: 6, transition: "background 0.1s" }}
                onMouseEnter={e => (e.currentTarget.style.background = C.brandLt)}
                onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                {t("viewAll")}
              </button>
            </div>
          </div>

          {/* body */}
          <div style={{ maxHeight: "420px", overflowY: "auto" }}>
            {loading ? (
              <div style={{ padding: "32px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                {[1,2,3].map(i => (
                  <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: "var(--op-bg)", flexShrink: 0 }} />
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ height: 12, background: "var(--op-bg)", borderRadius: 4, width: "70%" }} />
                      <div style={{ height: 10, background: "var(--op-bg)", borderRadius: 4, width: "45%" }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : displayNotifs.length === 0 ? (
              <div style={{ padding: "40px 16px", textAlign: "center" }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: C.brandLt, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill={C.brand}/>
                  </svg>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.navy, marginBottom: 4 }}>{t("allCaughtUp")}</div>
                <div style={{ fontSize: 12, color: C.muted }}>{t("noNewNotifications")}</div>
              </div>
            ) : displayNotifs.map((n, i) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.isRead) markRead(n.id, { stopPropagation: () => {} } as React.MouseEvent);
                  const url = resolveNotifUrl(n);
                  if (url) { setOpen(false); navigate(url); }
                }}
                style={{
                  display: "flex", gap: 12, padding: "12px 16px",
                  borderBottom: i < notifs.length - 1 ? `1px solid ${C.border}` : "none",
                  background: n.isRead ? "var(--op-white, #FFFFFF)" : "var(--op-accent-lt)",
                  cursor: "pointer", transition: "background 0.1s" }}
                onMouseEnter={e => (e.currentTarget.style.background = n.isRead ? C.bg : "var(--op-accent-lt)")}
                onMouseLeave={e => (e.currentTarget.style.background = n.isRead ? "var(--op-white, #FFFFFF)" : "var(--op-accent-lt)")}
              >
                {/* type icon */}
                <div style={{ width: 36, height: 36, borderRadius: 8, background: n.isRead ? C.bg : C.brandLt, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <NotifTypeIcon type={String(n.type ?? "")} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: n.isRead ? 400 : 600, color: C.text, lineHeight: 1.35 }}>
                      {n.groupCount && n.groupCount > 1
                        ? t("grouped", {
                          ns: "notifications",
                          count: n.groupCount,
                          type: t(`type.${String(n.type ?? "")}`, { ns: "notifications", defaultValue: String(n.type ?? "") }),
                          resourceName: n.title })
                        : n.title}
                    </span>
                    {!n.isRead && (
                      <button
                        onClick={e => markRead(n.id, e)}
                        title={t("markAsRead")}
                        aria-label={t("markAsRead")}
                        style={{ flexShrink: 0, background: "none", border: "none", cursor: "pointer", color: C.muted, display: "flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, borderRadius: 4, padding: 0 }}
                        onMouseEnter={e => (e.currentTarget.style.background = C.border)}
                        onMouseLeave={e => (e.currentTarget.style.background = "none")}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                          <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/>
                        </svg>
                      </button>
                    )}
                  </div>
                  {n.message && (
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                      {n.message}
                    </div>
                  )}
                  {!!n.tags?.length && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                      {n.tags.map((tag) => (
                        <span
                          key={tag}
                          aria-label={t("tagBadge", { ns: "notifications", tag })}
                          style={{ fontSize: 10, padding: "2px 6px", borderRadius: 999, background: "var(--op-accent-lt)", color: "var(--op-accent)" }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                    {!n.isRead && <span style={{ width: 6, height: 6, borderRadius: "50%", background: C.brand, display: "inline-block", flexShrink: 0 }} />}
                    {n.createdAt && (
                      <span style={{ fontSize: 11, color: C.muted }}>
                        {new Date(n.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* footer */}
          {notifs.length > 0 && (
            <div style={{ padding: "10px 16px", borderTop: `1px solid ${C.border}`, textAlign: "center" }}>
              <button onClick={() => { setOpen(false); navigate("/notifications"); }}
                style={{ fontSize: 12, color: C.brand, background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
                {t("viewAllNotifications")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── BranchSelector sub-component ─────────────────────────────────────────────
function BranchSelector() {
  const { t } = useTranslation("topbar");
  const { activeBranchId, setActiveBranchId, branches, canViewAllBranches, branchLoading } = useBranch();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Avoid flashing while the branch list is still loading
  if (branchLoading) return null;

  // Only render if tenant has multiple branches
  if (branches.length < 2) return null;

  const active = branches.find(b => b.id === activeBranchId);
  const label = active ? active.name : t("allBranches", "All Branches");

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t("switchBranch", "Switch branch")}
        style={{
          display: "flex", alignItems: "center", gap: "0.375rem",
          height: "1.75rem", padding: "0 0.625rem",
          background: open ? C.bg : "transparent",
          border: `1px solid ${C.border}`,
          borderRadius: "4px", color: C.textSub,
          fontSize: "0.75rem", cursor: "pointer",
          transition: "background 0.1s, border-color 0.1s",
          maxWidth: "9rem", overflow: "hidden" }}
        onMouseEnter={e => { e.currentTarget.style.background = C.bg; e.currentTarget.style.borderColor = "var(--op-border-strong)"; }}
        onMouseLeave={e => { e.currentTarget.style.background = open ? C.bg : "transparent"; e.currentTarget.style.borderColor = C.border; }}
        data-testid="branch-selector"
      >
        {/* Branch icon */}
        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
          <circle cx="4" cy="4" r="2.5" stroke="currentColor" strokeWidth="1.5"/>
          <circle cx="12" cy="4" r="2.5" stroke="currentColor" strokeWidth="1.5"/>
          <circle cx="8" cy="13" r="2.5" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M4 6.5v2a4 4 0 004 4M12 6.5v2a4 4 0 01-4 4" stroke="currentColor" strokeWidth="1.5"/>
        </svg>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        <svg width="8" height="8" viewBox="0 0 10 10" fill="none" style={{ flexShrink: 0 }}>
          <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          style={{
            position: "absolute", top: "calc(100% + 4px)", right: 0,
            background: "var(--op-white, #FFFFFF)", border: `1px solid ${C.border}`,
            borderRadius: "6px", boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
            minWidth: "11rem", zIndex: 300, overflow: "hidden" }}
        >
          {/* All Branches option — only for hierarchy roles with full tenant access */}
          {canViewAllBranches && (
            <>
              <button
                role="option"
                aria-selected={activeBranchId === null}
                onClick={() => { setActiveBranchId(null); setOpen(false); }}
                style={{
                  display: "block", width: "100%", textAlign: "left",
                  padding: "0.5rem 0.75rem", fontSize: "0.8125rem",
                  background: activeBranchId === null ? C.brandLt : "transparent",
                  color: activeBranchId === null ? C.brand : C.text,
                  border: "none", cursor: "pointer",
                  fontWeight: activeBranchId === null ? 600 : 400 }}
                onMouseEnter={e => { if (activeBranchId !== null) e.currentTarget.style.background = C.bg; }}
                onMouseLeave={e => { if (activeBranchId !== null) e.currentTarget.style.background = "transparent"; }}
              >
                {t("allBranches", "All Branches")}
              </button>
              <div style={{ height: "1px", background: C.border, margin: "0 0.5rem" }} />
            </>
          )}
          {branches.map(b => (
            <button
              key={b.id}
              role="option"
              aria-selected={activeBranchId === b.id}
              onClick={() => { setActiveBranchId(b.id); setOpen(false); }}
              style={{
                display: "block", width: "100%", textAlign: "left",
                padding: "0.5rem 0.75rem", fontSize: "0.8125rem",
                background: activeBranchId === b.id ? C.brandLt : "transparent",
                color: activeBranchId === b.id ? C.brand : C.text,
                border: "none", cursor: "pointer",
                fontWeight: activeBranchId === b.id ? 600 : 400 }}
              onMouseEnter={e => { if (activeBranchId !== b.id) e.currentTarget.style.background = C.bg; }}
              onMouseLeave={e => { if (activeBranchId !== b.id) e.currentTarget.style.background = "transparent"; }}
            >
              {b.name}
              {b.isDefault && (
                <span style={{ color: C.muted, fontWeight: 400, fontSize: "0.6875rem", marginLeft: "0.375rem" }}>
                  {t("homeBranch", "Home")}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── AIAssistantButton sub-component ──────────────────────────────────────────
// Reads AI_ASSISTANT_ENABLED from Vite env (import.meta.env.VITE_AI_ASSISTANT_ENABLED)
// or falls back to the window-level flag for runtime injection.
function AIAssistantButton() {
  const { t } = useTranslation("topbar");
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [chatbotIconError, setChatbotIconError] = useState(false);

  // Cmd/Ctrl+K shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCopilotOpen(prev => !prev);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label={t("aiCopilotAria")}
        aria-expanded={copilotOpen}
        onClick={() => setCopilotOpen(o => !o)}
        title={t("aiCopilotTitle")}
        className={`topbar-icon-btn${copilotOpen ? " is-active" : ""}`}
        style={{ borderRadius: 10, overflow: "hidden" }}
        data-testid="ai-assistant-button"
        data-track-feature="ai-assistant-toggle"
      >
        {!chatbotIconError ? (
          <img
            src="/chatbot/chatbot.png"
            alt=""
            width={18}
            height={18}
            style={{
              width: 18,
              height: 18,
              objectFit: "cover",
              display: "block",
              opacity: copilotOpen ? 1 : 0.85 }}
            onError={() => setChatbotIconError(true)}
          />
        ) : (
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden style={{ flexShrink: 0 }}>
            <path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5L8 1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
          </svg>
        )}
      </button>

      <CopilotPanel
        isOpen={copilotOpen}
        onClose={() => setCopilotOpen(false)}
      />
    </>
  );
}

// ── OrgSwitcher sub-component ─────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function OrgSwitcher({ user }: { user: AuthUser }) {
  const { t } = useTranslation("topbar");
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const tenants = user.tenants ?? [];
  const isSingleTenant = tenants.length <= 1;
  const currentName = user.tenantName ?? user.tenantId;

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleSwitch = async (tenantId: string) => {
    if (tenantId === user.tenantId) { setOpen(false); return; }
    setSwitching(true);
    try {
      await api.post("/api/auth/switch-tenant", { tenantId });
      setOpen(false);
      window.location.href = "/";
    } catch {
      // Toast notification would be shown here; for now just close
      setOpen(false);
    } finally {
      setSwitching(false);
    }
  };

  // Single tenant: render as static non-interactive label (Req 9.4 / Property 13)
  if (isSingleTenant) {
    return (
      <span
        style={{ fontSize: "0.8125rem", color: "rgba(255,255,255,0.85)", fontWeight: 500, flexShrink: 0, userSelect: "none" }}
        data-testid="org-switcher-label"
      >
        {currentName}
      </span>
    );
  }

  return (
    <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }} data-testid="org-switcher">
      <button
        type="button"
        aria-label={t("switchOrg")}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        disabled={switching}
        style={{
          display: "flex", alignItems: "center", gap: "0.25rem",
          background: "transparent", border: "none",
          color: "rgba(255,255,255,0.85)", cursor: "pointer",
          fontSize: "0.8125rem", fontWeight: 500,
          padding: "0.25rem 0.375rem", borderRadius: "4px",
          transition: "background 0.1s" }}
        onMouseEnter={e => (e.currentTarget.style.background = "rgba(255,255,255,0.1)")}
        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
      >
        <span>{currentName}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ opacity: 0.7 }}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 0.5rem)", right: 0, background: "var(--op-text-inverse, #FFFFFF)", border: `1px solid ${C.border}`, borderRadius: "4px", boxShadow: "0 8px 16px rgba(0,0,0,0.15)", zIndex: 1000, minWidth: "14rem", overflow: "hidden" }}>
          <div style={{ padding: "0.5rem 1rem 0.375rem", fontSize: "0.6875rem", color: C.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {t("switchOrg")}
          </div>
          {tenants.map(tenant => (
            <button
              key={tenant.id}
              type="button"
              onClick={() => handleSwitch(tenant.id)}
              style={{
                display: "flex", alignItems: "center", gap: "0.5rem",
                width: "100%", padding: "0.5rem 1rem",
                background: tenant.id === user.tenantId ? "var(--op-accent-lt)" : "none",
                border: "none", cursor: "pointer", textAlign: "left",
                color: "var(--op-text)", fontSize: "0.8125rem" }}
              onMouseEnter={e => { if (tenant.id !== user.tenantId) e.currentTarget.style.background = C.bg; }}
              onMouseLeave={e => { if (tenant.id !== user.tenantId) e.currentTarget.style.background = "none"; }}
            >
              {tenant.id === user.tenantId && (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0 }}>
                  <path d="M2 6l3 3 5-5" stroke={C.brand} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
              <span style={{ marginLeft: tenant.id === user.tenantId ? 0 : "1.25rem" }}>{tenant.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── UserMenu sub-component ────────────────────────────────────────────────────
function UserMenu({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const { t: tt } = useTranslation("topbar");
  const { t: tn } = useTranslation("nav");
  const { t: ta } = useTranslation("actions");
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const initials = `${(user.firstName ?? "")[0] ?? ""}${(user.lastName ?? "")[0] ?? ""}`.toUpperCase();
  const moduleRoleLabels = Object.entries(user.moduleRoles ?? {})
    .filter(([, value]) => Boolean(value))
    .map(([module, value]) => `${module}: ${String(value).replace(/_/g, " ")}`);
  const roleLabel = moduleRoleLabels.length > 0
    ? moduleRoleLabels.slice(0, 2).join(" · ")
    : String(user.role ?? "user").replace(/_/g, " ");

  // Fetch profile to get avatar (reuses cache from ProfileSettings)
  const { data: profile } = useQuery({
    queryKey: ["users", "me"],
    queryFn: () => api.get("/api/users/me").then(r => r.data),
    staleTime: 5 * 60 * 1000 });

  // avatarUrl may be a UUID (fileId from new upload flow) or a legacy full URL.
  // Resolve UUID → presigned GET URL; pass full URLs through as-is.
  const rawAvatarUrl: string | null = profile?.avatarUrl || null;
  const isFileId = rawAvatarUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawAvatarUrl)
    : false;

  const { data: resolvedAvatarUrl } = useQuery<string | null>({
    queryKey: ["avatar-url", rawAvatarUrl],
    queryFn: async () => {
      if (!rawAvatarUrl) return null;
      if (!isFileId) return rawAvatarUrl;
      const r = await api.get(`/api/files/${rawAvatarUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!rawAvatarUrl,
    staleTime: 45 * 60 * 1000, // presigned URLs last 60 min; refresh at 45
    retry: false });

  const avatarUrl: string | null = resolvedAvatarUrl ?? null;
  const [avatarError, setAvatarError] = useState(false);
  useEffect(() => { setAvatarError(false); /* eslint-disable-line react-hooks/set-state-in-effect */ }, [avatarUrl]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }} data-testid="user-menu">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={tt("userMenu")}
        aria-expanded={open}
        style={{
          display: "flex", alignItems: "center", gap: "0.5rem",
          height: "44px", padding: "0 0.25rem",
          background: "transparent",
          border: "none",
          borderRadius: "10px",
          color: C.text, cursor: "pointer", flexShrink: 0,
          transition: "background 0.15s",
          whiteSpace: "nowrap" }}
        onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
      >
        {/* Avatar */}
        <span style={{
          width: "1.875rem", height: "1.875rem", borderRadius: "9999px",
          background: "var(--op-accent)", border: "2px solid var(--op-border)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "0.625rem", fontWeight: 700, flexShrink: 0,
          overflow: "hidden", color: "var(--op-text-inverse)" }}>
          {avatarUrl && !avatarError
            ? <img src={avatarUrl} alt={initials} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setAvatarError(true)} />
            : initials
          }
        </span>
        {/* Name + email */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: C.text, lineHeight: 1.25, maxWidth: "9rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {user.firstName} {user.lastName}
          </span>
          <span style={{ fontSize: "0.6875rem", color: C.muted, lineHeight: 1.2, maxWidth: "9rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {user.email}
          </span>
        </div>
        {/* Chevron */}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ opacity: 0.45, flexShrink: 0 }}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, background: "var(--op-white, #FFFFFF)", border: "1px solid var(--op-border)", borderRadius: "14px", boxShadow: "0 8px 24px rgba(0,0,0,0.10)", zIndex: 1000, minWidth: "15rem", overflow: "hidden" }}>
          {/* Header */}
          <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-bg)", background: "var(--op-bg)", display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div style={{
              width: 38, height: 38, borderRadius: "50%", flexShrink: 0,
              background: "var(--op-accent)", color: "var(--op-text-inverse)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "0.875rem", fontWeight: 700, overflow: "hidden" }}>
              {avatarUrl && !avatarError
                ? <img src={avatarUrl} alt={initials} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setAvatarError(true)} />
                : initials
              }
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-brand)" }}>{user.firstName} {user.lastName}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{user.email}</div>
              <span style={{ marginTop: "0.25rem", display: "inline-block", fontSize: "0.65rem", background: "var(--op-accent-lt)", color: "var(--op-accent-dk)", padding: "2px 7px", borderRadius: "20px", textTransform: "capitalize", fontWeight: 600 }} title={moduleRoleLabels.join(" · ") || String(user.role ?? "user")}>
                {roleLabel}
              </span>
            </div>
          </div>
          {/* Menu items */}
          {[
            { label: tt("profile"), href: "/settings/profile" },
            { label: tt("notifications"), href: "/notifications" },
            { label: tn("settings"), href: "/settings" },
          ].map(item => (
            <button
              key={item.href}
              type="button"
              onClick={() => { navigate(item.href); setOpen(false); }}
              style={{ display: "block", width: "100%", padding: "0.625rem 1rem", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "var(--op-secondary)", fontSize: "0.8125rem", transition: "background 0.1s" }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >
              {item.label}
            </button>
          ))}
          <div style={{ borderTop: "1px solid var(--op-bg)" }}>
            <button
              type="button"
              onClick={() => { setOpen(false); onLogout(); }}
              style={{ display: "block", width: "100%", padding: "0.625rem 1rem", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "var(--op-danger)", fontSize: "0.8125rem", fontWeight: 500, transition: "background 0.1s" }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--op-danger-bg)")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >{ta("signOut")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── TopBar (main export) ──────────────────────────────────────────────────────
export function TopBar({ user, notificationCount, onLogout, createActionsEnabled, isMainApp: _isMainApp = true }: TopBarProps) {
  const { t } = useTranslation("topbar");
  const navigate = useNavigate();
  const _canCreate = createActionsEnabled && hasWritePermission(user.permissions);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const closeLauncher = useCallback(() => setLauncherOpen(false), []);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const { allowedRoutes } = useSubdomain();

  const { data: tenant } = useQuery({
    queryKey: ["tenant", "current"],
    queryFn: () => api.get("/api/auth/tenants/current").then(r => r.data),
    staleTime: 5 * 60 * 1000 });
  
  const rawOrgLogoUrl: string | null = tenant?.logoUrl || null;
  const isOrgLogoFileId = rawOrgLogoUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawOrgLogoUrl)
    : false;

  const { data: resolvedOrgLogoUrl } = useQuery<string | null>({
    queryKey: ["org-logo-url", rawOrgLogoUrl],
    queryFn: async () => {
      if (!rawOrgLogoUrl) return null;
      if (!isOrgLogoFileId) return rawOrgLogoUrl;
      const r = await api.get(`/api/files/${rawOrgLogoUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!rawOrgLogoUrl,
    staleTime: 45 * 60 * 1000,
    retry: false });

  const orgLogoUrl: string | null = resolvedOrgLogoUrl ?? null;
  const [orgLogoError, setOrgLogoError] = useState(false);
  useEffect(() => { setOrgLogoError(false); /* eslint-disable-line react-hooks/set-state-in-effect */ }, [orgLogoUrl]);
  // Tenant brand colors are no longer applied globally to respect user personal accent preferences
  // If you want to re-enable tenant branding, uncomment this block and adjust logic to prioritize user preferences
  // useLayoutEffect(() => {
  //   const root = document.documentElement;
  //   const primary = tenant?.brandColors?.primary;
  //   if (typeof primary === "string" && primary.trim()) {
  //     // Only apply tenant brand color if user hasn't set a personal accent
  //     const userAccent = localStorage.getItem("Opseron-accent");
  //     if (!userAccent) {
  //       root.style.setProperty("--c-brand", primary);
  //       root.style.setProperty("--slds-brand", primary);
  //     }
  //   }
  // }, [tenant?.brandColors?.primary]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchFocused(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <>
    {/* ── SINGLE UNIFIED TOP BAR ── */}
    <header
      data-testid="topbar"
      className="topbar-unified"
      style={{
        position: "fixed",
        top: "10px",
        right: "10px",
        height: "52px",
        zIndex: 200,
        background: "var(--op-white)",
        borderRadius: "14px",
        border: "1px solid var(--op-border)",
        boxShadow: "0 2px 12px rgba(0,0,0,0.08)",
        display: "flex",
        alignItems: "center",
        padding: "0 0.75rem",
        gap: "0.5rem",
        overflow: "visible",   /* allow dropdowns to escape the pill */
        minWidth: 0 }}
    >
      {/* App Launcher waffle */}
      <button
        type="button"
        aria-label={t("appLauncherAria")}
        onClick={() => setLauncherOpen(o => !o)}
        style={{
          width: 32, height: 32, borderRadius: "8px",
          background: launcherOpen ? "var(--op-accent-lt)" : "transparent",
          border: "none", color: launcherOpen ? "var(--op-accent)" : "var(--op-muted)",
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer", transition: "all 0.15s", flexShrink: 0 }}
        onMouseEnter={e => { e.currentTarget.style.background = "var(--op-bg)"; e.currentTarget.style.color = "var(--op-secondary)"; }}
        onMouseLeave={e => { e.currentTarget.style.background = launcherOpen ? "var(--op-accent-lt)" : "transparent"; e.currentTarget.style.color = launcherOpen ? "var(--op-accent)" : "var(--op-muted)"; }}
        data-testid="app-launcher-button"
        data-track-feature="app-launcher-toggle"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <rect x="0" y="0" width="6" height="6" rx="1.5" fill="currentColor"/>
          <rect x="10" y="0" width="6" height="6" rx="1.5" fill="currentColor"/>
          <rect x="0" y="10" width="6" height="6" rx="1.5" fill="currentColor"/>
          <rect x="10" y="10" width="6" height="6" rx="1.5" fill="currentColor"/>
        </svg>
      </button>

      {/* Logo */}
      <div
        role="link" tabIndex={0}
        onClick={() => navigate("/")}
        onKeyDown={e => e.key === "Enter" && navigate("/")}
        style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", userSelect: "none" }}
        data-testid="brand"
      >
        {orgLogoUrl && !orgLogoError ? (
          <img src={orgLogoUrl} alt={t("orgLogoAlt")} style={{ width: 32, height: 32, objectFit: "contain", borderRadius: "50%", flexShrink: 0 }} onError={() => setOrgLogoError(true)} />
        ) : (
          <div style={{
            width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
            background: "var(--op-accent)",
            display: "flex", alignItems: "center", justifyContent: "center",
            border: "1px solid var(--op-border)" }}>
          </div>
        )}
        <span style={{ fontWeight: 700, fontSize: "0.9375rem", color: C.text, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
          {user.tenantName ?? user.tenantId}
        </span>
      </div>

      {/* Spacer to push right-side actions to the end */}
      <div style={{ flex: 1 }} />

      {/* Branch selector — only renders when tenant has multiple branches */}
      <BranchSelector />

      {/* Search */}
      {!searchFocused ? (
        <button
          type="button"
          aria-label={t("searchAria")}
          onClick={() => setSearchFocused(true)}
          className="topbar-icon-btn"
        >
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5"/>
            <path d="M11 11l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
      ) : (
        <div ref={searchRef} style={{ width: "220px" }}>
          <GlobalSearch user={user} />
        </div>
      )}

      {/* Notification bell */}
      <NotificationBell count={notificationCount} />

      {/* AI Copilot (Ctrl+K) */}
      <AIAssistantButton />

      {/* Info / Help icon */}
      <button
        type="button"
        aria-label={t("helpAria")}
        data-track-feature="help-button"
        className="topbar-icon-btn"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
      </button>

      {/* User profile */}
      <UserMenu user={user} onLogout={onLogout} />
    </header>

    <AppLauncher open={launcherOpen} onClose={closeLauncher} allowedRoutes={allowedRoutes} isAdmin={user.role === "admin"} userRole={user.role} />
    </>
  );
}

export default TopBar;
