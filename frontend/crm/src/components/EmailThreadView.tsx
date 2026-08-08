import React, { useState } from "react";
import { Eye, Mail, Reply, Loader2, Inbox } from "lucide-react";
import { useCrmEmailTracking } from "../hooks";
import type { EmailThread, EmailThreadList, EmailMessage } from "../api";

function formatDate(value: string): string {
  const d = new Date(value);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function TrackingBadge({ message }: { message: EmailMessage }) {
  const { data } = useCrmEmailTracking(message.id);
  const [open, setOpen] = useState(false);
  const openCount = data?.openCount ?? 0;
  const clickCount = data?.clickCount ?? 0;

  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
      <button
        className="op-btn op-btn--ghost op-btn--xs"
        style={{ color: openCount > 0 ? "var(--op-accent)" : "var(--op-muted)", padding: "2px 6px", borderRadius: 999 }}
        onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        title={`Opens: ${openCount} · Clicks: ${clickCount}`}
        aria-label={`Email tracking — ${openCount} opens, ${clickCount} clicks`}
      >
        <Eye size={13} />
        <span style={{ fontSize: "0.72rem", fontWeight: 600 }}>{openCount}</span>
      </button>
      {open && (
        <div
          className="op-section-card"
          style={{ position: "absolute", right: 0, top: "100%", zIndex: 10, padding: "0.75rem 1rem", minWidth: 220, boxShadow: "var(--op-shadow-lg)" }}
          onClick={e => e.stopPropagation()}
        >
          <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.5rem" }}>
            Email tracking
          </div>
          <div style={{ fontSize: "0.78rem", color: "var(--op-muted)", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
            <span>Opens: <strong style={{ color: "var(--op-text)" }}>{openCount}</strong></span>
            <span>Clicks: <strong style={{ color: "var(--op-text)" }}>{clickCount}</strong></span>
            {data?.firstOpenedAt && <span>First opened: {formatDate(data.firstOpenedAt)}</span>}
            {data?.lastClickedAt && <span>Last clicked: {formatDate(data.lastClickedAt)}</span>}
            {openCount === 0 && clickCount === 0 && <span>No engagement yet</span>}
          </div>
        </div>
      )}
    </span>
  );
}

function MessageCard({ message, isReply, onReply }: { message: EmailMessage; isReply: boolean; onReply: (m: EmailMessage) => void }) {
  return (
    <div
      className="op-section-card"
      style={{
        padding: "0.9rem 1.1rem",
        marginLeft: isReply ? "1.5rem" : 0,
        borderLeft: isReply ? "3px solid var(--op-accent)" : undefined,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.4rem", flexWrap: "wrap" }}>
        <span style={{ fontWeight: 600, color: "var(--op-text)", fontSize: "0.9rem" }}>
          {message.direction === "inbound" ? "In" : "Out"}
        </span>
        <span style={{ fontSize: "0.82rem", color: "var(--op-muted)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {message.from} → {message.to}
        </span>
        <span style={{ fontSize: "0.78rem", color: "var(--op-muted)" }}>{formatDate(message.sentAt)}</span>
        <TrackingBadge message={message} />
        <button
          className="op-btn op-btn--ghost op-btn--xs"
          onClick={e => { e.stopPropagation(); onReply(message); }}
          title="Reply"
          aria-label="Reply to this email"
        >
          <Reply size={13} />
        </button>
      </div>
      {!isReply && (
        <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.35rem" }}>
          {message.subject}
        </div>
      )}
      <div
        style={{ fontSize: "0.85rem", color: "var(--op-text)", lineHeight: 1.55, wordBreak: "break-word" }}
        dangerouslySetInnerHTML={{ __html: message.bodyHtml }}
      />
    </div>
  );
}

interface EmailThreadViewProps {
  data?: EmailThreadList;
  isLoading: boolean;
  onReply: (message: EmailMessage) => void;
}

export function EmailThreadView({ data, isLoading, onReply }: EmailThreadViewProps) {
  const threads = data?.threads ?? [];

  if (isLoading) {
    return (
      <div className="op-section-card" style={{ padding: "2rem", textAlign: "center" }}>
        <Loader2 size={22} style={{ color: "var(--op-muted)", animation: "op-spin 0.6s linear infinite" }} />
      </div>
    );
  }

  if (threads.length === 0) {
    return (
      <div className="op-section-card" style={{ padding: "2.5rem 2rem", textAlign: "center" }}>
        <Inbox size={32} style={{ color: "var(--op-muted)", marginBottom: "0.75rem" }} />
        <p style={{ color: "var(--op-muted)", margin: 0 }}>No emails yet. Compose the first message to start a thread.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {threads.map((thread: EmailThread) => (
        <div key={thread.threadId}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
            <Mail size={14} style={{ color: "var(--op-accent)" }} />
            <span style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--op-text)" }}>{thread.subject}</span>
            <span className="op-badge op-badge--neutral" style={{ fontSize: "0.72rem" }}>
              {thread.messageCount} message{thread.messageCount !== 1 ? "s" : ""}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {thread.messages.map((message, idx) => (
              <MessageCard key={message.id} message={message} isReply={idx > 0} onReply={onReply} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
