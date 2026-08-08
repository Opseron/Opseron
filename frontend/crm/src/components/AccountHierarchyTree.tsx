import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Building2, Network } from "lucide-react";

interface AccountNode {
  id: string;
  name: string;
  industry?: string;
  sizeTier?: string;
  healthScore?: number;
  children?: AccountNode[];
}

interface AccountHierarchyTreeProps {
  accountId: string;
}

function healthColor(score?: number): string {
  if (score == null) return "var(--op-muted)";
  if (score >= 70) return "var(--op-success-600, var(--op-badge-green))";
  if (score >= 40) return "var(--op-badge-amber)";
  return "var(--op-danger-600, var(--op-badge-red))";
}

function TreeNode({
  node,
  depth = 0,
  currentId,
}: {
  node: AccountNode;
  depth?: number;
  currentId: string;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children && node.children.length > 0;
  const isCurrent = node.id === currentId;

  return (
    <div style={{ marginLeft: depth > 0 ? "1.5rem" : 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          padding: "0.5rem 0.75rem",
          borderRadius: "var(--radius-md, 6px)",
          background: isCurrent ? "var(--op-info-bg)" : "transparent",
          border: isCurrent ? "1px solid var(--op-accent)" : "1px solid transparent",
          marginBottom: "0.25rem",
          cursor: hasChildren ? "pointer" : "default",
          transition: "background 0.15s",
        }}
        onClick={() => hasChildren && setExpanded(e => !e)}
      >
        {hasChildren ? (
          <span style={{ fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))", width: 14, flexShrink: 0 }}>
            {expanded ? "▼" : "▶"}
          </span>
        ) : (
          <span style={{ width: 14, flexShrink: 0 }} />
        )}
        <Building2 size={14} style={{ flexShrink: 0, color: "var(--op-muted)" }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontWeight: isCurrent ? 700 : 500,
            fontSize: "0.875rem",
            color: isCurrent ? "var(--op-accent)" : "var(--op-text, var(--op-text))",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {node.name}
            {isCurrent && (
              <span style={{
                marginLeft: "0.5rem", fontSize: "0.65rem", fontWeight: 600,
                background: "var(--op-accent)", color: "#fff",
                padding: "1px 6px", borderRadius: "9999px",
              }}>
                Current
              </span>
            )}
          </div>
          {(node.industry || node.sizeTier) && (
            <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))" }}>
              {[node.industry, node.sizeTier].filter(Boolean).join(" · ")}
            </div>
          )}
        </div>
        {node.healthScore != null && (
          <span style={{
            fontSize: "0.75rem", fontWeight: 700,
            color: healthColor(node.healthScore),
            flexShrink: 0,
          }}>
            {node.healthScore}
          </span>
        )}
        {hasChildren && (
          <span style={{
            fontSize: "0.65rem", color: "var(--op-text-muted, var(--op-muted))",
            background: "var(--op-neutral-100, var(--op-gray-100))",
            padding: "1px 6px", borderRadius: "9999px", flexShrink: 0,
          }}>
            {node.children!.length}
          </span>
        )}
      </div>

      {hasChildren && expanded && (
        <div style={{
          borderLeft: "2px solid var(--op-border, var(--op-gray-200))",
          marginLeft: "1.25rem",
          paddingLeft: "0.25rem",
        }}>
          {node.children!.map(child => (
            <TreeNode key={child.id} node={child} depth={depth + 1} currentId={currentId} />
          ))}
        </div>
      )}
    </div>
  );
}

function mapHierarchyApiToNode(raw: Record<string, unknown>): AccountNode {
  const companyName = String(raw["companyName"] ?? raw["name"] ?? "Account");
  const childrenRaw = raw["children"];
  const children = Array.isArray(childrenRaw)
    ? (childrenRaw as Record<string, unknown>[]).map(mapHierarchyApiToNode)
    : undefined;
  return {
    id: String(raw["id"] ?? ""),
    name: companyName,
    industry: raw["industry"] != null ? String(raw["industry"]) : undefined,
    sizeTier: raw["sizeTier"] != null ? String(raw["sizeTier"]) : undefined,
    healthScore: typeof raw["healthScore"] === "number" ? raw["healthScore"] : undefined,
    children,
  };
}

export function AccountHierarchyTree({ accountId }: AccountHierarchyTreeProps) {
  const { data, isLoading, error } = useQuery<AccountNode>({
    queryKey: ["account-hierarchy", accountId],
    queryFn: async () => {
      const raw = await customFetch<Record<string, unknown>>(`/api/crm/accounts/${accountId}/hierarchy`);
      return mapHierarchyApiToNode(raw);
    },
    retry: false,
  });

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{
            height: 44, borderRadius: 6,
            background: "var(--op-neutral-100, var(--op-gray-100))",
            marginLeft: i === 3 ? "1.5rem" : 0,
            animation: "pulse 1.5s ease-in-out infinite",
          }} />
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
        <Network size={22} style={{ marginBottom: 8, color: "var(--op-muted)" }} />
        <div style={{ fontWeight: 600, marginBottom: 4 }}>No hierarchy data</div>
        <div style={{ fontSize: "0.75rem" }}>This account has no parent or child accounts.</div>
      </div>
    );
  }

  return (
    <div>
      <TreeNode node={data} currentId={accountId} />
    </div>
  );
}