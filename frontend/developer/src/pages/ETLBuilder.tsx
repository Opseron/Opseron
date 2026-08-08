import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  Handle,
  Position,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

// ─── Types ────────────────────────────────────────────────────────────────────

type PipelineNodeType =
  | "source_rest_api" | "source_csv_upload" | "source_platform_entity"
  | "transform_field_mapping" | "transform_filter" | "transform_aggregate"
  | "transform_formula" | "transform_deduplication"
  | "destination_platform_entity" | "destination_rest_api" | "destination_csv_export";

interface PipelineNodeData extends Record<string, unknown> {
  nodeType: PipelineNodeType;
  label: string;
  config: Record<string, unknown>;
}

interface Pipeline {
  id: string;
  name: string;
  description?: string;
  status: string;
  nodes: Array<{ id: string; type: PipelineNodeType; position: { x: number; y: number }; data: Record<string, unknown> }>;
  edges: Array<{ id: string; source: string; target: string; sourceHandle?: string; targetHandle?: string }>;
}

// ─── Node palette definitions ─────────────────────────────────────────────────

function buildNodePalette(t: (key: string, fallback: string) => string) {
  return [
  {
    group: t("developer.etl.sources", "Sources"),
    accent: "var(--op-info)",
    items: [
      { type: "source_rest_api" as PipelineNodeType, label: t("developer.etl.restApi", "REST API"), icon: t("developer.etl.icon.api", "API"), desc: t("developer.etl.restApiDesc", "Fetch from HTTP endpoint") },
      { type: "source_csv_upload" as PipelineNodeType, label: t("developer.etl.csvUpload", "CSV Upload"), icon: t("developer.etl.icon.csv", "CSV"), desc: t("developer.etl.csvUploadDesc", "Parse CSV data") },
      { type: "source_platform_entity" as PipelineNodeType, label: t("developer.etl.platformEntity", "Platform Entity"), icon: t("developer.etl.icon.db", "DB"), desc: t("developer.etl.platformEntityDesc", "Read from ERP entity") },
    ],
  },
  {
    group: t("developer.etl.transforms", "Transforms"),
    accent: "var(--op-chart-3)",
    items: [
      { type: "transform_field_mapping" as PipelineNodeType, label: t("developer.etl.fieldMapping", "Field Mapping"), icon: t("developer.etl.icon.map", "MAP"), desc: t("developer.etl.fieldMappingDesc", "Rename/select fields") },
      { type: "transform_filter" as PipelineNodeType, label: t("developer.etl.filter", "Filter"), icon: t("developer.etl.icon.filter", "FLT"), desc: t("developer.etl.filterDesc", "Filter records by condition") },
      { type: "transform_aggregate" as PipelineNodeType, label: "Aggregate", icon: "∑", desc: "Group and aggregate" },
      { type: "transform_formula" as PipelineNodeType, label: "Formula", icon: "ƒ", desc: "Compute derived field" },
      { type: "transform_deduplication" as PipelineNodeType, label: t("developer.etl.deduplication", "Deduplication"), icon: t("developer.etl.icon.dedup", "DED"), desc: t("developer.etl.deduplicationDesc", "Remove duplicate records") },
    ],
  },
  {
    group: t("developer.etl.destinations", "Destinations"),
    accent: "var(--op-success)",
    items: [
      { type: "destination_platform_entity" as PipelineNodeType, label: t("developer.etl.platformEntity", "Platform Entity"), icon: t("developer.etl.icon.db", "DB"), desc: t("developer.etl.platformEntityWriteDesc", "Write to ERP entity") },
      { type: "destination_rest_api" as PipelineNodeType, label: t("developer.etl.restApi", "REST API"), icon: t("developer.etl.icon.api", "API"), desc: t("developer.etl.restApiPostDesc", "POST to HTTP endpoint") },
      { type: "destination_csv_export" as PipelineNodeType, label: t("developer.etl.csvExport", "CSV Export"), icon: t("developer.etl.icon.csv", "CSV"), desc: t("developer.etl.csvExportDesc", "Export as CSV file") },
    ],
  },
  ];
}

function getAccent(type: PipelineNodeType): string {
  if (type.startsWith("source_")) return "var(--op-info)";
  if (type.startsWith("transform_")) return "var(--op-chart-3)";
  return "var(--op-success)";
}

function getIcon(type: PipelineNodeType): string {
  if (type.includes("api")) return "API";
  if (type.includes("csv")) return "CSV";
  if (type.includes("platform_entity")) return "DB";
  if (type.includes("filter")) return "FLT";
  if (type.includes("mapping")) return "MAP";
  if (type.includes("aggregate")) return "∑";
  if (type.includes("formula")) return "ƒ";
  if (type.includes("dedup")) return "DED";
  return "CFG";
}

function getLabel(type: PipelineNodeType): string {
  return type.replace(/_/g, " ");
}

// ─── Custom node component ────────────────────────────────────────────────────

function ETLNode({
  data,
  selected,
  getIcon,
  getLabel,
}: {
  data: PipelineNodeData;
  selected?: boolean;
  getIcon: (type: PipelineNodeType) => string;
  getLabel: (type: PipelineNodeType) => string;
}) {
  const accent = getAccent(data.nodeType);
  const icon = getIcon(data.nodeType);
  const isSource = data.nodeType.startsWith("source_");
  const isDest = data.nodeType.startsWith("destination_");

  return (
    <div
      style={{
        background: "var(--op-surface, #fff)",
        border: `2px solid ${selected ? accent : "var(--op-border)"}`,
        borderRadius: 10,
        minWidth: 160,
        boxShadow: selected ? `0 0 0 3px ${accent}33` : "0 1px 4px rgba(0,0,0,0.08)",
        transition: "border-color 0.15s, box-shadow 0.15s",
      }}
    >
      {/* Top handle (input) — not for sources */}
      {!isSource && (
        <Handle type="target" position={Position.Top} style={{ background: accent, width: 10, height: 10 }} />
      )}

      <div style={{ padding: "10px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 30, height: 30, borderRadius: 6,
              background: `${accent}18`,
              border: `1px solid ${accent}30`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "1rem", flexShrink: 0,
            }}
          >
            {icon}
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--op-text, var(--op-brand-lt))" }}>
              {data.label}
            </div>
            <div style={{ fontSize: "0.6875rem", color: accent, fontWeight: 500, marginTop: 1 }}>
              {getLabel(data.nodeType)}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom handle (output) — not for destinations */}
      {!isDest && (
        <Handle type="source" position={Position.Bottom} style={{ background: accent, width: 10, height: 10 }} />
      )}
    </div>
  );
}

// ─── Config panel ─────────────────────────────────────────────────────────────

function NodeConfigPanel({
  node,
  onChange,
  onClose,
}: {
  node: Node<PipelineNodeData>;
  onChange: (id: string, config: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { nodeType, config } = node.data;
  const accent = getAccent(nodeType);

  function set(key: string, value: unknown) {
    onChange(node.id, { ...config, [key]: value });
  }

  function renderFields() {
    switch (nodeType) {
      case "source_rest_api":
        return (
          <>
            <Field label="URL" value={config["url"] as string ?? ""} onChange={v => set("url", v)} placeholder="https://api.example.com/data" />
            <SelectField label="Method" value={config["method"] as string ?? "GET"} options={["GET", "POST"]} onChange={v => set("method", v)} />
            <TextareaField label="Headers (JSON)" value={config["headers"] as string ?? ""} onChange={v => set("headers", v)} placeholder='{"Authorization": "Bearer ..."}' />
            <TextareaField label="Body (JSON)" value={config["body"] as string ?? ""} onChange={v => set("body", v)} placeholder='{"key": "value"}' />
          </>
        );
      case "source_csv_upload":
        return (
          <TextareaField label="CSV Content" value={config["csvContent"] as string ?? ""} onChange={v => set("csvContent", v)} placeholder="id,name,email&#10;1,Alice,alice@example.com" rows={8} />
        );
      case "source_platform_entity":
        return (
          <>
            <SelectField label="Entity Type" value={config["entityType"] as string ?? "leads"} options={["leads", "contacts", "accounts", "products", "employees"]} onChange={v => set("entityType", v)} />
            <Field label="Filter (JSON)" value={config["filters"] as string ?? ""} onChange={v => set("filters", v)} placeholder='{"status": "active"}' />
          </>
        );
      case "transform_field_mapping":
        return <MappingsEditor mappings={(config["mappings"] as Array<{ from: string; to: string }>) ?? []} onChange={v => set("mappings", v)} />;
      case "transform_filter":
        return <ConditionsEditor conditions={(config["conditions"] as Array<{ field: string; operator: string; value: string }>) ?? []} onChange={v => set("conditions", v)} />;
      case "transform_aggregate":
        return (
          <>
            <Field label="Group By Field" value={config["groupBy"] as string ?? ""} onChange={v => set("groupBy", v)} placeholder="category" />
            <AggregatesEditor aggregates={(config["aggregates"] as Array<{ field: string; function: string; as: string }>) ?? []} onChange={v => set("aggregates", v)} />
          </>
        );
      case "transform_formula":
        return (
          <>
            <Field label="Output Field Name" value={config["outputField"] as string ?? ""} onChange={v => set("outputField", v)} placeholder="total_price" />
            <Field label="Expression" value={config["expression"] as string ?? ""} onChange={v => set("expression", v)} placeholder="{price} * {quantity}" />
            <p style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 4 }}>
              Use {"{fieldName}"} to reference fields. Only math operators allowed.
            </p>
          </>
        );
      case "transform_deduplication":
        return (
          <Field label="Key Fields (comma-separated)" value={Array.isArray(config["keyFields"]) ? (config["keyFields"] as string[]).join(", ") : (config["keyFields"] as string ?? "")} onChange={v => set("keyFields", v.split(",").map((s: string) => s.trim()).filter(Boolean))} placeholder="email, phone" />
        );
      case "destination_platform_entity":
        return (
          <SelectField label="Entity Type" value={config["entityType"] as string ?? "leads"} options={["leads", "contacts", "accounts", "products", "employees"]} onChange={v => set("entityType", v)} />
        );
      case "destination_rest_api":
        return (
          <>
            <Field label="URL" value={config["url"] as string ?? ""} onChange={v => set("url", v)} placeholder="https://api.example.com/ingest" />
            <SelectField label="Method" value={config["method"] as string ?? "POST"} options={["POST", "PUT", "PATCH"]} onChange={v => set("method", v)} />
            <TextareaField label="Headers (JSON)" value={config["headers"] as string ?? ""} onChange={v => set("headers", v)} placeholder='{"Authorization": "Bearer ..."}' />
          </>
        );
      case "destination_csv_export":
        return (
          <Field label="Filename" value={config["filename"] as string ?? "export.csv"} onChange={v => set("filename", v)} placeholder="export.csv" />
        );
      default:
        return <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>No configuration needed.</p>;
    }
  }

  return (
    <div
      style={{
        width: 280,
        background: "var(--op-surface, #fff)",
        borderLeft: "1px solid var(--op-border, var(--op-gray-200))",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid var(--op-border, var(--op-gray-200))",
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: `${accent}08`,
        }}
      >
        <span style={{ fontSize: "1.25rem" }}>{getIcon(nodeType)}</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{node.data.label}</div>
          <div style={{ fontSize: "0.6875rem", color: accent }}>{getLabel(nodeType)}</div>
        </div>
        <button
          onClick={onClose}
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)", fontSize: "1rem" }}
        >
          {t("actions.close", "Close")}
        </button>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
        <NodeLabelField label="Node Label" value={node.data.label} onChange={v => onChange(node.id, { ...config, _label: v })} />
        <hr style={{ margin: "12px 0", border: "none", borderTop: "1px solid var(--op-border, var(--op-gray-200))" }} />
        {renderFields()}
      </div>
    </div>
  );
}

// ─── Small form helpers ───────────────────────────────────────────────────────

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4, color: "var(--op-muted)" }}>{label}</label>
      <input
        className="op-input"
        style={{ fontSize: "0.8125rem", padding: "6px 8px" }}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function NodeLabelField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4, color: "var(--op-muted)" }}>{label}</label>
      <input
        className="op-input"
        style={{ fontSize: "0.8125rem", padding: "6px 8px" }}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4, color: "var(--op-muted)" }}>{label}</label>
      <select
        className="op-input"
        style={{ fontSize: "0.8125rem", padding: "6px 8px" }}
        value={value}
        onChange={e => onChange(e.target.value)}
      >
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

function TextareaField({ label, value, onChange, placeholder, rows = 4 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4, color: "var(--op-muted)" }}>{label}</label>
      <textarea
        className="op-input"
        style={{ fontSize: "0.8125rem", padding: "6px 8px", resize: "vertical", minHeight: rows * 20 }}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
      />
    </div>
  );
}

function MappingsEditor({ mappings, onChange }: { mappings: Array<{ from: string; to: string }>; onChange: (v: Array<{ from: string; to: string }>) => void }) {
  const { t } = useTranslation();
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6, color: "var(--op-muted)" }}>Field Mappings</label>
      {mappings.map((m, i) => (
        <div key={i} style={{ display: "flex", gap: 4, marginBottom: 4, alignItems: "center" }}>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="from" value={m.from} onChange={e => { const n = [...mappings]; n[i] = { ...m, from: e.target.value }; onChange(n); }} />
          <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>→</span>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="to" value={m.to} onChange={e => { const n = [...mappings]; n[i] = { ...m, to: e.target.value }; onChange(n); }} />
          <button onClick={() => onChange(mappings.filter((_, j) => j !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger)", fontSize: "0.875rem" }}>{t("actions.remove", "Remove")}</button>
        </div>
      ))}
      <button className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: "0.75rem", marginTop: 4 }} onClick={() => onChange([...mappings, { from: "", to: "" }])}>+ Add Mapping</button>
    </div>
  );
}

function ConditionsEditor({ conditions, onChange }: { conditions: Array<{ field: string; operator: string; value: string }>; onChange: (v: Array<{ field: string; operator: string; value: string }>) => void }) {
  const { t } = useTranslation();
  const ops = ["eq", "neq", "gt", "lt", "contains", "in"];
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6, color: "var(--op-muted)" }}>Filter Conditions</label>
      {conditions.map((c, i) => (
        <div key={i} style={{ display: "flex", gap: 4, marginBottom: 4, alignItems: "center" }}>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="field" value={c.field} onChange={e => { const n = [...conditions]; n[i] = { ...c, field: e.target.value }; onChange(n); }} />
          <select className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px" }} value={c.operator} onChange={e => { const n = [...conditions]; n[i] = { ...c, operator: e.target.value }; onChange(n); }}>
            {ops.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="value" value={c.value} onChange={e => { const n = [...conditions]; n[i] = { ...c, value: e.target.value }; onChange(n); }} />
          <button onClick={() => onChange(conditions.filter((_, j) => j !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger)", fontSize: "0.875rem" }}>{t("actions.remove", "Remove")}</button>
        </div>
      ))}
      <button className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: "0.75rem", marginTop: 4 }} onClick={() => onChange([...conditions, { field: "", operator: "eq", value: "" }])}>+ Add Condition</button>
    </div>
  );
}

function AggregatesEditor({ aggregates, onChange }: { aggregates: Array<{ field: string; function: string; as: string }>; onChange: (v: Array<{ field: string; function: string; as: string }>) => void }) {
  const { t } = useTranslation();
  const fns = ["count", "sum", "avg", "min", "max"];
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6, color: "var(--op-muted)" }}>Aggregates</label>
      {aggregates.map((a, i) => (
        <div key={i} style={{ display: "flex", gap: 4, marginBottom: 4, alignItems: "center" }}>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="field" value={a.field} onChange={e => { const n = [...aggregates]; n[i] = { ...a, field: e.target.value }; onChange(n); }} />
          <select className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px" }} value={a.function} onChange={e => { const n = [...aggregates]; n[i] = { ...a, function: e.target.value }; onChange(n); }}>
            {fns.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <input className="op-input" style={{ fontSize: "0.75rem", padding: "4px 6px", flex: 1 }} placeholder="as" value={a.as} onChange={e => { const n = [...aggregates]; n[i] = { ...a, as: e.target.value }; onChange(n); }} />
          <button onClick={() => onChange(aggregates.filter((_, j) => j !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger)", fontSize: "0.875rem" }}>{t("actions.remove", "Remove")}</button>
        </div>
      ))}
      <button className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: "0.75rem", marginTop: 4 }} onClick={() => onChange([...aggregates, { field: "", function: "count", as: "" }])}>+ Add Aggregate</button>
    </div>
  );
}

// ─── Main ETLBuilder page ─────────────────────────────────────────────────────

export default function ETLBuilder() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const tenantId = (user as { tenantId?: string })?.tenantId ?? "";
  const navigate = useNavigate();
  const qc = useQueryClient();

  const NODE_PALETTE = React.useMemo(() => buildNodePalette((key, fallback) => t(key, fallback)), [t]);

  const getIcon = React.useCallback((type: PipelineNodeType): string => {
    const all = NODE_PALETTE.flatMap(g => g.items);
    return all.find(i => i.type === type)?.icon ?? t("developer.etl.icon.config", "CFG");
  }, [NODE_PALETTE, t]);

  const getLabel = React.useCallback((type: PipelineNodeType): string => {
    const all = NODE_PALETTE.flatMap(g => g.items);
    return all.find(i => i.type === type)?.label ?? type;
  }, [NODE_PALETTE]);

  const nodeTypes: NodeTypes = React.useMemo(() => ({
    etlNode: ((props: { data: PipelineNodeData; selected?: boolean }) => (
      <ETLNode {...props} getIcon={getIcon} getLabel={getLabel} />
    )) as unknown as NodeTypes[string],
  }), [getIcon, getLabel]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PipelineNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [pipelineName, setPipelineName] = useState("Untitled Pipeline");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{ status: string; recordsProcessed: number; errorCount: number } | null>(null);
  const [running, setRunning] = useState(false);
  const nodeIdCounter = useRef(1);

  const { data: pipeline, isLoading } = useQuery<Pipeline>({
    queryKey: ["etl-pipeline", id, tenantId],
    queryFn: () =>
      api.get(`/api/integrations/pipelines/${id}`, { headers: { "x-tenant-id": tenantId } }).then(r => r.data),
    enabled: !!id && !!tenantId,
  });

  // Load pipeline into canvas
  useEffect(() => {
    if (!pipeline) return;
    setPipelineName(pipeline.name);
    const flowNodes: Node<PipelineNodeData>[] = pipeline.nodes.map(n => ({
      id: n.id,
      type: "etlNode",
      position: n.position,
      data: {
        nodeType: n.type,
        label: (n.data["label"] as string) ?? getLabel(n.type),
        config: n.data,
      },
    }));
    const flowEdges: Edge[] = pipeline.edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      style: { stroke: "var(--op-gray-400)", strokeWidth: 2 },
      animated: true,
    }));
    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [pipeline, setNodes, setEdges, getLabel]);

  const saveMutation = useMutation({
    mutationFn: (payload: { name: string; nodes: unknown[]; edges: unknown[] }) =>
      api.patch(`/api/integrations/pipelines/${id}`, payload, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["etl-pipeline", id, tenantId] }),
  });

  function handleSave() {
    const apiNodes = nodes.map(n => ({
      id: n.id,
      type: n.data.nodeType,
      position: n.position,
      data: { ...n.data.config, label: n.data.label },
    }));
    const apiEdges = edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
    }));
    saveMutation.mutate({ name: pipelineName, nodes: apiNodes, edges: apiEdges });
  }

  async function handleRun() {
    setRunning(true);
    setRunResult(null);
    try {
      // Save first
      await handleSave();
      const res = await api.post(`/api/integrations/pipelines/${id}/run`, {}, { headers: { "x-tenant-id": tenantId } });
      setRunResult(res.data);
    } catch {
      setRunResult({ status: "failed", recordsProcessed: 0, errorCount: 1 });
    } finally {
      setRunning(false);
    }
  }

  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges(eds => addEdge({ ...connection, animated: true, style: { stroke: "var(--op-gray-400)", strokeWidth: 2 } }, eds)),
    [setEdges],
  );

  function addNode(type: PipelineNodeType) {
    const newId = `node_${Date.now()}_${nodeIdCounter.current++}`;
    const newNode: Node<PipelineNodeData> = {
      id: newId,
      type: "etlNode",
      position: { x: 200 + Math.random() * 200, y: 100 + Math.random() * 200 },
      data: { nodeType: type, label: getLabel(type), config: {} },
    };
    setNodes(nds => [...nds, newNode]);
    setSelectedNodeId(newId);
  }

  function updateNodeConfig(nodeId: string, config: Record<string, unknown>) {
    setNodes(nds =>
      nds.map(n => {
        if (n.id !== nodeId) return n;
        const label = (config["_label"] as string) ?? n.data.label;
        const cleanConfig = { ...config };
        delete cleanConfig["_label"];
        return { ...n, data: { ...n.data, label, config: cleanConfig } };
      }),
    );
  }

  const selectedNode = nodes.find(n => n.id === selectedNodeId) ?? null;

  if (isLoading) {
    return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--op-space-3)",
          padding: "8px 16px",
          borderBottom: "1px solid var(--op-border, var(--op-gray-200))",
          background: "var(--op-surface, #fff)",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => navigate("/developer/etl")}
          style={{ fontSize: "0.8125rem" }}
        >
          {t("actions.back", "Back")}
        </button>
        <input
          style={{
            border: "1px solid var(--op-border, var(--op-gray-200))",
            borderRadius: 6,
            padding: "4px 10px",
            fontSize: "0.9375rem",
            fontWeight: 600,
            background: "transparent",
            color: "var(--op-text, var(--op-brand-lt))",
            minWidth: 200,
          }}
          value={pipelineName}
          onChange={e => setPipelineName(e.target.value)}
        />
        <div style={{ marginLeft: "auto", display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          {runResult && (
            <span
              style={{
                fontSize: "0.75rem",
                padding: "3px 10px",
                borderRadius: 99,
                background: runResult.status === "completed" ? "var(--op-accent-lt)" : "var(--op-danger-bg)",
                color: runResult.status === "completed" ? "var(--op-success)" : "var(--op-danger)",
                fontWeight: 600,
              }}
            >
              {runResult.status === "completed"
                ? `${t("status.done", "Done")} ${runResult.recordsProcessed} ${t("common.records", "records")}`
                : `${t("status.failed", "Failed")} (${runResult.errorCount} ${t("common.errors", "errors")})`}
            </span>
          )}
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={handleSave}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? "Saving…" : "Save"}
          </button>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={handleRun}
            disabled={running}
            style={{ background: "var(--op-success)", border: "none" }}
          >
            {running ? "Running…" : "Run"}
          </button>
        </div>
      </div>

      {/* Main area */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Left sidebar — node palette */}
        <div
          style={{
            width: 200,
            borderRight: "1px solid var(--op-border, var(--op-gray-200))",
            background: "var(--op-surface, #fff)",
            overflowY: "auto",
            flexShrink: 0,
            padding: "12px 0",
          }}
        >
          {NODE_PALETTE.map(group => (
            <div key={group.group} style={{ marginBottom: 16 }}>
              <div
                style={{
                  fontSize: "0.6875rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: group.accent,
                  padding: "0 12px",
                  marginBottom: 6,
                }}
              >
                {group.group}
              </div>
              {group.items.map(item => (
                <button
                  key={item.type}
                  onClick={() => addNode(item.type)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    width: "100%",
                    padding: "6px 12px",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    textAlign: "left",
                    borderRadius: 0,
                    transition: "background 0.1s",
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = `${group.accent}10`)}
                  onMouseLeave={e => (e.currentTarget.style.background = "none")}
                >
                  <span style={{ fontSize: "1rem", flexShrink: 0 }}>{item.icon}</span>
                  <div>
                    <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--op-text, var(--op-brand-lt))" }}>{item.label}</div>
                    <div style={{ fontSize: "0.6875rem", color: "var(--op-muted, var(--op-muted))", lineHeight: 1.3 }}>{item.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </div>

        {/* Canvas */}
        <div style={{ flex: 1, position: "relative" }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            deleteKeyCode="Delete"
          >
            <Background color="var(--op-border)" gap={20} />
            <Controls />
            <MiniMap
              nodeColor={n => getAccent((n.data as PipelineNodeData).nodeType)}
              style={{ background: "var(--op-surface, #fff)", border: "1px solid var(--op-border, var(--op-gray-200))" }}
            />
            {nodes.length === 0 && (
              <Panel position="top-center">
                <div
                  style={{
                    marginTop: "20vh",
                    textAlign: "center",
                    color: "var(--op-muted, var(--op-muted))",
                    pointerEvents: "none",
                  }}
                >
                  <div style={{ fontSize: "2.5rem", marginBottom: 8 }}>ETL</div>
                  <p style={{ fontWeight: 600, marginBottom: 4 }}>Start building your pipeline</p>
                  <p style={{ fontSize: "0.875rem" }}>Click a node type in the left panel to add it to the canvas</p>
                </div>
              </Panel>
            )}
          </ReactFlow>
        </div>

        {/* Right sidebar — node config */}
        {selectedNode && (
          <NodeConfigPanel
            node={selectedNode}
            onChange={updateNodeConfig}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>
    </div>
  );
}
