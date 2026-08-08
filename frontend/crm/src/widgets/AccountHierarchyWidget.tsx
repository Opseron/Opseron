import React from "react";

interface AccountNode {
  id: string;
  name?: string;
  companyName?: string;
  children?: AccountNode[];
}

function countNodes(node: AccountNode): number {
  return 1 + (node.children ?? []).reduce((s, c) => s + countNodes(c), 0);
}

export function AccountHierarchyWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const root = data as AccountNode | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load hierarchy</div>
      </div>
    );
  }

  const totalAccounts = root ? countNodes(root) : 0;
  const childCount = root?.children?.length ?? 0;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>Account Hierarchy</div>
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ height: 14, background: "var(--op-bg)", borderRadius: 4, width: i === 1 ? "80%" : i === 2 ? "60%" : "40%" }} />
          ))}
        </div>
      ) : !root ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>No hierarchy data</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "var(--op-text)", fontWeight: 500 }}>ORG {root.companyName ?? root.name ?? ""}</span>
            <span style={{ fontSize: 11, color: "var(--op-muted)" }}>Root</span>
          </div>
          <div style={{ display: "flex", gap: 16, marginTop: 4 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--op-accent)" }}>{totalAccounts}</div>
              <div style={{ fontSize: 10, color: "var(--op-muted)" }}>Total</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--op-success)" }}>{childCount}</div>
              <div style={{ fontSize: 10, color: "var(--op-muted)" }}>Children</div>
            </div>
          </div>
          {childCount > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4 }}>
              {root.children!.slice(0, 3).map(child => (
                <div key={child.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--op-muted)" }}>
                  <span>└</span>
                  <span>ORG {child.companyName ?? child.name ?? ""}</span>
                  {child.children?.length ? <span style={{ color: "var(--op-muted)" }}>+{child.children.length}</span> : null}
                </div>
              ))}
              {childCount > 3 && (
                <div style={{ fontSize: 11, color: "var(--op-muted)", paddingLeft: 14 }}>+{childCount - 3} more</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
