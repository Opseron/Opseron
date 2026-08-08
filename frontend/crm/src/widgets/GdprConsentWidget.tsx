import React from "react";

interface GdprConsentData {
  consentDate?: string;
  source?: string;
  scope?: string;
  optedOut: boolean;
}

export function GdprConsentWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as GdprConsentData | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load GDPR consent data</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>GDPR Consent</div>
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ height: 20, background: "var(--op-bg)", borderRadius: 4 }} />
          ))}
        </div>
      ) : !d ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>No consent record found</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "3px 10px", borderRadius: "9999px",
            background: d.optedOut ? "var(--op-danger-bg)" : "var(--op-accent-lt)",
            color: d.optedOut ? "var(--op-badge-red)" : "var(--op-success)",
            fontSize: 12, fontWeight: 700,
            alignSelf: "flex-start" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: d.optedOut ? "var(--op-badge-red)" : "var(--op-success)" }} />
            {d.optedOut ? "Opted Out" : "Opted In"}
          </div>
          {d.consentDate && (
            <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
              Consent: {new Date(d.consentDate).toLocaleDateString()}
            </div>
          )}
          {d.source && (
            <div style={{ fontSize: 11, color: "var(--op-muted)" }}>Source: {d.source}</div>
          )}
          {d.scope && (
            <div style={{ fontSize: 11, color: "var(--op-muted)" }}>Scope: {d.scope}</div>
          )}
        </div>
      )}
    </div>
  );
}
