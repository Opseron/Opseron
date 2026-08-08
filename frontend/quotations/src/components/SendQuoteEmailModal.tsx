import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Send, Loader2, X } from "lucide-react";
import { customFetch, quotationsKeys } from "@workspace/api-client-react";
import { sendQuotation } from "../api";

interface EmailSignature {
  id: string;
  name: string;
  bodyHtml?: string | null;
  isDefault: boolean;
}

interface SendQuoteEmailModalProps {
  quoteId: string;
  onClose: () => void;
}

export default function SendQuoteEmailModal({ quoteId, onClose }: SendQuoteEmailModalProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: rawSignatures, isLoading } = useQuery({
    queryKey: ["crm-email-signatures"],
    queryFn: () => customFetch<EmailSignature[]>("/api/crm/email-signatures"),
  });
  const signatures = ((rawSignatures ?? []) as unknown) as EmailSignature[] | undefined;

  const [signatureId, setSignatureId] = useState<string>("");
  const activeSignature = signatureId
    ? signatures?.find((s) => s.id === signatureId)
    : signatures?.find((s) => s.isDefault) ?? signatures?.[0];

  const sendMutation = useMutation({
    mutationFn: () => sendQuotation(quoteId, { signatureId: activeSignature?.id || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: quotationsKeys.detail(quoteId) });
      qc.invalidateQueries({ queryKey: quotationsKeys.all() });
      toast.success(t("quotations.emailQueued", "Quotation email queued"));
      onClose();
    },
    onError: () => toast.error(t("quotations.emailFailed", "Failed to send quotation email")),
  });

  const selected = activeSignature;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "var(--op-space-4)",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(34rem, 95vw)", padding: "1.25rem" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
          <span style={{ fontWeight: 600, color: "var(--op-text)" }}>
            {t("quotations.sendEmail", "Send Quotation by Email")}
          </span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: "0.85rem", color: "var(--op-muted)", marginBottom: "1rem" }}>
          {t("quotations.sendEmailHint", "The quotation PDF will be emailed to the customer contact linked to the opportunity. Choose a signature to attach.")}
        </p>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>
            {t("common.signature", "Signature")}
          </span>
          {isLoading ? (
            <Loader2 size={16} style={{ animation: "op-spin 0.6s linear infinite", color: "var(--op-muted)" }} />
          ) : !signatures || signatures.length === 0 ? (
            <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
              {t("quotations.noSignatures", "No signatures — create one in CRM → Email Signatures.")}
            </span>
          ) : (
            <select className="op-input" value={activeSignature?.id ?? ""} onChange={e => setSignatureId(e.target.value)} aria-label="Email signature">
              {signatures.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.isDefault ? " (default)" : ""}
                </option>
              ))}
            </select>
          )}
        </label>

        {selected?.bodyHtml && (
          <div className="op-section-card" style={{ marginTop: "0.75rem", padding: "0.75rem", fontSize: "0.85rem" }} dangerouslySetInnerHTML={{ __html: selected.bodyHtml }} />
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1.25rem" }}>
          <button className="op-btn op-btn--ghost" onClick={onClose}>
            {t("actions.cancel", "Cancel")}
          </button>
          <button
            className="op-btn op-btn--primary"
            disabled={sendMutation.isPending}
            onClick={() => sendMutation.mutate()}
          >
            {sendMutation.isPending ? <Loader2 size={16} style={{ animation: "op-spin 0.6s linear infinite" }} /> : <Send size={16} />}
            {t("quotations.sendEmail", "Send Email")}
          </button>
        </div>
      </div>
    </div>
  );
}
