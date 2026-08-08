import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import { useTicketComments, useAddTicketComment, useDeleteTicketComment } from "../../hooks";
import { sanitizeHtml } from "@shared/utils/sanitizeHtml";

function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const hue = name.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  return (
    <div aria-label={name} style={{ width: size, height: size, borderRadius: "50%", background: `hsl(${hue},55%,55%)`, color: "#fff", fontWeight: 700, fontSize: size * 0.375, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {initials}
    </div>
  );
}

function highlightMentions(text: string): React.ReactNode {
  const parts = text.split(/(@\w+)/g);
  return parts.map((part, i) =>
    part.startsWith("@") ? <span key={i} style={{ color: "var(--op-accent)", fontWeight: 600 }}>{part}</span> : part
  );
}

interface EmailMessage {
  id: string;
  ticketId: string;
  fromAddress: string;
  toAddresses: string;
  ccAddresses?: string | null;
  subject: string;
  bodyHtml?: string | null;
  bodyText: string;
  direction: "inbound" | "outbound";
  attachments: Array<{ fileName: string; url?: string }>;
  sentAt: string;
}

function EmailThreadPanel({ ticketId }: { ticketId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [composeOpen, setComposeOpen] = useState(false);
  const [toAddr, setToAddr] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");

  const { data: emails, isLoading } = useQuery<EmailMessage[]>({
    queryKey: ["ticket-email-threads", ticketId],
    queryFn: () => customFetch<unknown>(`/api/tickets/${ticketId}/email-threads`).then(r => r as EmailMessage[]),
    enabled: !!ticketId,
  });

  const sendEmail = useMutation({
    mutationFn: (data: { toAddresses: string; subject: string; bodyText: string }) =>
      customFetch<unknown>(`/api/tickets/${ticketId}/email-threads`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-email-threads", ticketId] });
      toast.success("Email sent");
      setComposeOpen(false);
      setToAddr(""); setSubject(""); setBodyText("");
    },
    onError: () => toast.error("Failed to send email"),
  });

  const allEmails: EmailMessage[] = Array.isArray(emails) ? emails : [];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <span style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>{allEmails.length} {allEmails.length === 1 ? "email" : "emails"}</span>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setComposeOpen(o => !o)}>{composeOpen ? "Cancel" : "Compose Email"}</button>
      </div>
      {composeOpen && (
        <div style={{ marginBottom: "1rem", padding: "1rem", background: "var(--op-bg)", borderRadius: "8px", border: "1px solid var(--op-border)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <input className="op-input" placeholder="To (e.g. customer@example.com)" value={toAddr} onChange={e => setToAddr(e.target.value)} />
            <input className="op-input" placeholder="Subject" value={subject} onChange={e => setSubject(e.target.value)} />
            <textarea className="op-input" rows={5} placeholder="Write your message..." value={bodyText} onChange={e => setBodyText(e.target.value)} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button className="op-btn op-btn--primary op-btn--sm" disabled={sendEmail.isPending || !toAddr.trim() || !subject.trim() || !bodyText.trim()} onClick={() => sendEmail.mutate({ toAddresses: toAddr.trim(), subject: subject.trim(), bodyText: bodyText.trim() })}>
                {sendEmail.isPending ? "Sending…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
      {isLoading ? (
        <div className="op-spinner" style={{ margin: "1rem auto" }} />
      ) : allEmails.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13, padding: "2rem" }}>
          {t("tickets.noEmailHistory", "No email history for this ticket.")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {allEmails.map(email => {
            const isInbound = email.direction === "inbound";
            return (
              <div key={email.id} style={{ padding: "0.75rem 1rem", borderRadius: "8px", border: "1px solid var(--op-border)", background: isInbound ? "var(--op-surface)" : "var(--op-accent-lt)", borderLeft: `3px solid ${isInbound ? "var(--op-muted)" : "var(--op-accent)"}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.25rem" }}>
                  <span style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{isInbound ? `From: ${email.fromAddress}` : `To: ${email.toAddresses}`}</span>
                  <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>{new Date(email.sentAt).toLocaleString()}</span>
                </div>
                <div style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: "0.25rem" }}>{email.subject}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-secondary)", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
                  {email.bodyHtml ? <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(email.bodyHtml) }} /> : email.bodyText}
                </div>
                {email.attachments && email.attachments.length > 0 && (
                  <div style={{ marginTop: "0.5rem", display: "flex", gap: "0.375rem", flexWrap: "wrap" }}>
                    {email.attachments.map((att, idx) => (
                      <a key={idx} href={att.url ?? "#"} target="_blank" rel="noopener noreferrer" style={{ fontSize: "0.6875rem", padding: "2px 8px", borderRadius: "4px", background: "var(--op-bg)", color: "var(--op-accent)", textDecoration: "none" }}>
                        {att.fileName}
                      </a>
                    ))}
                  </div>
                )}
                <div style={{ marginTop: "0.375rem" }}>
                  <span style={{ fontSize: "0.625rem", color: "var(--op-muted)", textTransform: "uppercase" }}>{isInbound ? "Inbound" : "Outbound"}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface Comment {
  id: string;
  content: string;
  authorName?: string;
  authorId?: string;
  isInternal?: boolean;
  createdAt?: string;
}

function FeedEntry({ comment, onDelete, isOwn }: { comment: Comment; onDelete: () => void; isOwn: boolean }) {
  const name = comment.authorName ?? comment.authorId ?? "Unknown";
  const [deleting, setDeleting] = useState(false);

  const handleDelete = () => {
    if (window.confirm("Delete this comment?")) {
      setDeleting(true);
      onDelete();
    }
  };

  return (
    <div style={{ display: "flex", gap: 10, paddingBottom: 16 }}>
      <Avatar name={name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 13 }}>{name}</span>
          {comment.isInternal && <span className="op-badge op-badge--yellow" style={{ fontSize: 10, padding: "1px 6px" }}>Internal</span>}
          {comment.createdAt && <span style={{ fontSize: 11, color: "var(--op-muted)", marginLeft: "auto" }}>{new Date(comment.createdAt).toLocaleString()}</span>}
          {isOwn && (
            <button type="button" onClick={handleDelete} disabled={deleting} style={{ background: "none", border: "none", color: "var(--op-danger)", cursor: "pointer", fontSize: 12, padding: 0 }}>
              {deleting ? "..." : "Delete"}
            </button>
          )}
        </div>
        <div style={{ fontSize: 13, color: "var(--op-secondary)", lineHeight: 1.6, background: comment.isInternal ? "var(--op-warning-bg)" : "var(--op-bg)", border: `1px solid ${comment.isInternal ? "var(--op-warning-bg)" : "var(--op-border)"}`, borderRadius: 8, padding: "8px 12px" }}>
          {highlightMentions(comment.content)}
        </div>
      </div>
    </div>
  );
}

function ReplyComposer({ ticketId }: { ticketId: string }) {
  const addComment = useAddTicketComment();
  const [content, setContent] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    addComment.mutate(
      { ticketId, content: content.trim(), isInternal },
      { onSuccess: () => setContent("") }
    );
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: 16 }}>
      <textarea className="op-input" rows={3} placeholder="Write a reply... (use @name to mention someone)" value={content} onChange={(e) => setContent(e.target.value)} style={{ marginBottom: 8 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
          <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
          Internal note
        </label>
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={!content.trim() || addComment.isPending} style={{ marginLeft: "auto" }}>
          {addComment.isPending ? "Sending…" : "Send Reply"}
        </button>
      </div>
    </form>
  );
}

function TasksPanel() {
  return (
    <div style={{ padding: "1rem", textAlign: "center", color: "var(--op-muted)", fontSize: 13 }}>
      No tasks linked to this ticket yet.
    </div>
  );
}

function KBPanel() {
  return (
    <div style={{ padding: "1rem", textAlign: "center", color: "var(--op-muted)", fontSize: 13 }}>
      No knowledge base articles linked yet.
    </div>
  );
}

type FeedTab = "notes" | "emails" | "tasks" | "kb";

export default function TicketCommentsTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: comments, isLoading } = useTicketComments(id ?? "");
  const deleteComment = useDeleteTicketComment();
  const [feedTab, setFeedTab] = useState<FeedTab>("notes");
  const [showEmailThread, setShowEmailThread] = useState(false);

  const allComments: Comment[] = Array.isArray(comments) ? (comments as Comment[]) : [];
  const currentUserId = "current"; // would come from auth context in real app

  const handleDeleteComment = (commentId: string) => {
    deleteComment.mutate({ ticketId: id!, commentId });
  };

  const feedTabs: { id: FeedTab; label: string }[] = [
    { id: "notes", label: t("tickets.notes", "Notes") },
    { id: "emails", label: t("tickets.emails", "Emails") },
    { id: "tasks", label: t("tickets.tasks", "Tasks") },
    { id: "kb", label: t("tickets.kb", "KB") },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="op-section-card">
        <div className="op-tabs">
          {feedTabs.map((tab) => (
            <button key={tab.id} type="button" onClick={() => setFeedTab(tab.id)} className={`op-tab${feedTab === tab.id ? " op-tab--active" : ""}`}>
              {tab.label}
            </button>
          ))}
          {feedTab === "emails" && (
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto" }} onClick={() => setShowEmailThread(!showEmailThread)}>
              {showEmailThread ? "Hide Thread" : "Email Thread"}
            </button>
          )}
        </div>
        <div style={{ padding: "1rem 1.25rem" }}>
          {feedTab === "notes" && (
            <>
              {isLoading ? (
                <div className="op-spinner" style={{ margin: "1rem auto" }} />
              ) : allComments.length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13, padding: "1rem" }}>
                  {t("tickets.noComments", "No comments yet.")}
                </div>
              ) : (
                allComments.map((c) => (
                  <FeedEntry key={c.id} comment={c} onDelete={() => handleDeleteComment(c.id)} isOwn={c.authorId === currentUserId} />
                ))
              )}
              <ReplyComposer ticketId={id ?? ""} />
            </>
          )}
          {feedTab === "emails" && <EmailThreadPanel ticketId={id ?? ""} />}
          {feedTab === "tasks" && <TasksPanel />}
          {feedTab === "kb" && <KBPanel />}
        </div>
      </div>
    </div>
  );
}
