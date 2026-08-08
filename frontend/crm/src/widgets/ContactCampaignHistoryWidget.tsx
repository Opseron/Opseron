import React from "react";
import { Megaphone } from "lucide-react";

interface CampaignMembership {
  id: string;
  name: string;
  status?: string;
  enrolledAt?: string;
  unsubscribed?: boolean;
}

export function ContactCampaignHistoryWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const campaigns = data as CampaignMembership[] | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load campaign history</div>
      </div>
    );
  }

  const activeCount = campaigns?.filter(c => c.status === "active" && !c.unsubscribed).length ?? 0;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>Campaign History</div>
        {!isLoading && campaigns && (
          <span style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 22, height: 22, borderRadius: "50%",
            background: "var(--op-accent-lt)", color: "var(--op-success)",
            fontSize: 11, fontWeight: 700 }}>
            {campaigns.length}
          </span>
        )}
      </div>

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[1, 2].map(i => (
            <div key={i} style={{ height: 28, background: "var(--op-bg)", borderRadius: 4 }} />
          ))}
        </div>
      ) : !campaigns || campaigns.length === 0 ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>No campaign memberships</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--op-text)" }}>{campaigns.length}</div>
              <div style={{ fontSize: 9, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Total</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--op-success)" }}>{activeCount}</div>
              <div style={{ fontSize: 9, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Active</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, overflow: "hidden" }}>
            {campaigns.slice(0, 3).map(c => (
              <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Megaphone size={12} style={{ flexShrink: 0 }} /> {c.name}
                </div>
                {c.unsubscribed ? (
                  <span style={{ fontSize: 9, color: "var(--op-badge-red)", fontWeight: 600, flexShrink: 0 }}>Unsub</span>
                ) : c.status ? (
                  <span style={{
                    fontSize: 9, fontWeight: 600, flexShrink: 0,
                    color: c.status === "active" ? "var(--op-success)" : "var(--op-muted)",
                    textTransform: "capitalize" }}>
                    {c.status}
                  </span>
                ) : null}
              </div>
            ))}
            {campaigns.length > 3 && (
              <div style={{ fontSize: 10, color: "var(--op-muted)" }}>+{campaigns.length - 3} more</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
