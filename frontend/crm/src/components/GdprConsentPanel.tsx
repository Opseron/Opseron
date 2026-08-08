import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, AlertTriangle } from "lucide-react";

export interface GdprConsent {
  consentDate?: string;
  source?: string;
  scope?: string;
  optedOut: boolean;
}

interface GdprConsentPanelProps {
  contactId: string;
}

function fmtDate(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function GdprConsentPanel({ contactId }: GdprConsentPanelProps) {
  const qc = useQueryClient();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const queryKey = ["contact-gdpr-consent", contactId];

  const { data, isLoading, error } = useQuery<GdprConsent>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/crm/contacts/${contactId}/gdpr-consent`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    retry: false,
  });

  const toggleMutation = useMutation({
    mutationFn: async (optedOut: boolean) => {
      const res = await fetch(`/api/crm/contacts/${contactId}/gdpr-consent`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ optedOut }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    onMutate: async (optedOut) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<GdprConsent>(queryKey);
      qc.setQueryData<GdprConsent>(queryKey, old => old ? { ...old, optedOut } : old);
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      qc.setQueryData(queryKey, ctx?.prev);
      toast.error("Failed to update consent preference");
    },
    onSuccess: (_, optedOut) => {
      qc.invalidateQueries({ queryKey });
      toast.success(optedOut ? "Contact opted out" : "Contact opted in");
    },
  });

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{ height: 32, background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 6 }} />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{
        textAlign: "center", padding: "2rem",
        color: "var(--op-text-muted, var(--op-muted))", fontSize: "0.875rem",
      }}>
        <div style={{ marginBottom: 8 }}><Lock size={28} /></div>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>No consent record</div>
        <div style={{ fontSize: "0.75rem" }}>No GDPR consent data found for this contact.</div>
      </div>
    );
  }

  return (
    <div>
      {data.optedOut && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "0.625rem 0.875rem",
          background: "var(--op-danger-50, var(--op-danger-bg))",
          border: "1px solid var(--op-danger-200, var(--op-danger-bg))",
          borderRadius: 6, marginBottom: 12,
          fontSize: "0.8rem", color: "var(--op-danger-700, var(--op-badge-red))",
        }}>
          <span style={{ display: "inline-flex", flexShrink: 0 }}><AlertTriangle size={16} /></span>
          <span style={{ fontWeight: 600 }}>This contact has opted out of marketing communications.</span>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="grid-2" style={{
          display: "grid", gridTemplateColumns: "1fr 1fr",
          gap: 8,
        }}>
          <div style={{
            padding: "0.75rem", borderRadius: 6,
            background: "var(--op-surface-raised, var(--op-gray-50))",
            border: "1px solid var(--op-border, var(--op-gray-200))",
          }}>
            <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))", marginBottom: 2, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Consent Date
            </div>
            <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{fmtDate(data.consentDate)}</div>
          </div>
          <div style={{
            padding: "0.75rem", borderRadius: 6,
            background: "var(--op-surface-raised, var(--op-gray-50))",
            border: "1px solid var(--op-border, var(--op-gray-200))",
          }}>
            <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))", marginBottom: 2, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Source
            </div>
            <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{data.source ?? "—"}</div>
          </div>
        </div>

        <div style={{
          padding: "0.75rem", borderRadius: 6,
          background: "var(--op-surface-raised, var(--op-gray-50))",
          border: "1px solid var(--op-border, var(--op-gray-200))",
        }}>
          <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))", marginBottom: 2, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Scope
          </div>
          <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{data.scope ?? "—"}</div>
        </div>

        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "0.75rem", borderRadius: 6,
          background: data.optedOut
            ? "var(--op-danger-50, var(--op-danger-bg))"
            : "var(--op-success-50, var(--op-success-bg))",
          border: `1px solid ${data.optedOut ? "var(--op-danger-200, var(--op-danger-bg))" : "var(--op-success-200, var(--op-success-bg))"}`,
        }}>
          <div>
            <div style={{ fontSize: "0.875rem", fontWeight: 600 }}>
              {data.optedOut ? "Opted Out" : "Opted In"}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted, var(--op-muted))" }}>
              {data.optedOut
                ? "Contact will not receive marketing emails"
                : "Contact is subscribed to marketing communications"}
            </div>
          </div>
          <button
            className="op-btn op-btn--sm"
            style={{
              background: data.optedOut ? "var(--op-success-600, var(--op-badge-green))" : "var(--op-danger-600, var(--op-badge-red))",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "4px 12px",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: "pointer",
              flexShrink: 0,
            }}
            onClick={() => toggleMutation.mutate(!data.optedOut)}
            disabled={toggleMutation.isPending}
          >
            {toggleMutation.isPending
              ? "Saving…"
              : data.optedOut
                ? "Opt In"
                : "Opt Out"}
          </button>
        </div>
      </div>
    </div>
  );
}

