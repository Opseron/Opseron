import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { sendESignRequest } from "../api";

type ESignStatus = "not_sent" | "pending" | "sent" | "viewed" | "signed" | "declined";

interface ESignaturePanelProps {
  quoteId: string;
  status: ESignStatus | string;
  /** Called after successfully sending the e-sign request */
  onSent?: () => void;
}

interface ESignResponse {
  signingUrl?: string;
  providerId?: string;
  status?: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  not_sent: { label: "Not sent",  color: "var(--op-muted)" },
  pending:  { label: "Pending",   color: "var(--op-warning-600, var(--op-badge-amber))" },
  sent:     { label: "Sent",      color: "var(--op-accent)" },
  viewed:   { label: "Viewed",    color: "var(--op-warning-600, var(--op-badge-amber))" },
  signed:   { label: "Signed",    color: "var(--op-success, var(--op-badge-green))" },
  declined: { label: "Declined",  color: "var(--op-danger, var(--op-badge-red))" },
};

export default function ESignaturePanel({ quoteId, status, onSent }: ESignaturePanelProps) {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingUrl, setSigningUrl] = useState<string | null>(null);

  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.not_sent;

  const sendRequest = useMutation({
    mutationFn: () => sendESignRequest(quoteId),
    onSuccess: (data) => {
      const res = (data ?? {}) as ESignResponse;
      if (res.signingUrl) setSigningUrl(res.signingUrl);
      qc.invalidateQueries({ queryKey: ["quotations", quoteId] });
      toast.success("E-signature request created — share the signing link with the customer");
      setConfirmOpen(false);
      onSent?.();
    },
    onError: () => toast.error("Failed to send e-signature request"),
  });

  const canSend = status === "not_sent" || status === "declined";

  const copySigningLink = async () => {
    if (!signingUrl) return;
    try {
      await navigator.clipboard.writeText(signingUrl);
      toast.success("Signing link copied");
    } catch {
      toast.error("Could not copy signing link");
    }
  };

  return (
    <div
      style={{
        display: "inline-flex", alignItems: "center", gap: "0.75rem",
        background: "var(--op-bg)",
        border: "1px solid var(--op-border)",
        borderRadius: "var(--radius)",
        padding: "0.5rem 0.875rem",
      }}
    >
      <span
        aria-hidden
        style={{
          width: 10,
          height: 10,
          borderRadius: "50%",
          background: cfg.color,
          flexShrink: 0,
        }}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: "0.1rem" }}>
        <span style={{ fontSize: "0.7rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          E-Signature
        </span>
        <span style={{ fontSize: "0.8rem", fontWeight: 600, color: cfg.color }}>
          {cfg.label}
        </span>
      </div>

      {canSend && !confirmOpen && (
        <button
          className="op-btn op-btn--primary"
          style={{ fontSize: "0.8rem", padding: "0.3rem 0.75rem", marginLeft: "0.25rem" }}
          onClick={() => setConfirmOpen(true)}
        >
          {status === "declined" ? "Resend" : "Send for Signature"}
        </button>
      )}

      {confirmOpen && (
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>Send e-sign request?</span>
          <button
            className="op-btn op-btn--primary"
            style={{ fontSize: "0.75rem", padding: "0.25rem 0.6rem" }}
            onClick={() => sendRequest.mutate()}
            disabled={sendRequest.isPending}
          >
            {sendRequest.isPending ? "Sending…" : "Confirm"}
          </button>
          <button
            className="op-btn op-btn--ghost"
            style={{ fontSize: "0.75rem", padding: "0.25rem 0.6rem" }}
            onClick={() => setConfirmOpen(false)}
            disabled={sendRequest.isPending}
          >
            Cancel
          </button>
        </div>
      )}

      {signingUrl && (
        <button
          className="op-btn op-btn--secondary"
          style={{ fontSize: "0.75rem", padding: "0.25rem 0.6rem", marginLeft: "0.25rem" }}
          onClick={copySigningLink}
          aria-label="Copy signing link"
        >
          Copy signing link
        </button>
      )}

      {status === "signed" && (
        <span style={{ fontSize: "0.75rem", color: "var(--op-success, var(--op-badge-green))", fontWeight: 500 }}>
          Document signed
        </span>
      )}
    </div>
  );
}
