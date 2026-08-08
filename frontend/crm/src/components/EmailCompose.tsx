import React, { useState } from "react";
import { Send, Loader2, Mail } from "lucide-react";
import { useComposeCrmEmail } from "../hooks";
import { EmailSignaturePicker } from "./EmailSignaturePicker";
import type { EmailSignature } from "../api";

interface EmailComposeProps {
  entityType: string;
  entityId: string;
  to?: string;
  subjectPrefix?: string;
  inReplyTo?: string;
  onSent?: () => void;
  onCancel?: () => void;
}

function toHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map(line => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"))
    .join("<br/>");
}

export function EmailCompose({ entityType, entityId, to: initialTo, subjectPrefix, inReplyTo, onSent, onCancel }: EmailComposeProps) {
  const composeMutation = useComposeCrmEmail();
  const [to, setTo] = useState(initialTo ?? "");
  const [subject, setSubject] = useState(subjectPrefix ?? "");
  const [body, setBody] = useState("");
  const [signature, setSignature] = useState<EmailSignature | undefined>(undefined);

  const handleSend = () => {
    if (!to.trim() || !subject.trim() || !body.trim()) return;
    const signatureHtml = signature?.bodyHtml;
    composeMutation.mutate(
      {
        to: to.trim(),
        subject: subject.trim(),
        bodyHtml: toHtml(body.trim()),
        bodyText: body.trim(),
        entityType,
        entityId,
        inReplyTo: inReplyTo ?? undefined,
        signatureHtml,
      },
      {
        onSuccess: () => {
          setBody("");
          setSubject("");
          setTo("");
          onSent?.();
        },
      },
    );
  };

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1rem" }}>
        <Mail size={16} style={{ color: "var(--op-accent)" }} />
        <span style={{ fontWeight: 600, color: "var(--op-text)" }}>
          {inReplyTo ? "Reply" : "Compose Email"}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>To</span>
          <input
            className="op-input"
            type="email"
            value={to}
            onChange={e => setTo(e.target.value)}
            placeholder="customer@example.com"
            aria-label="Recipient email"
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>Subject</span>
          <input
            className="op-input"
            type="text"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="Subject"
            aria-label="Email subject"
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>Message</span>
          <textarea
            className="op-input"
            rows={6}
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder="Write your message…"
            aria-label="Email body"
          />
        </label>
        <EmailSignaturePicker value={signature?.id} onChange={setSignature} />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.25rem" }}>
          {onCancel && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel} type="button">
              Cancel
            </button>
          )}
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={handleSend}
            disabled={composeMutation.isPending || !to.trim() || !subject.trim() || !body.trim()}
            type="button"
          >
            {composeMutation.isPending ? <Loader2 size={14} style={{ animation: "op-spin 0.6s linear infinite" }} /> : <Send size={14} />}
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
