import React, { useState, useRef, useCallback, useMemo } from "react";
import type { RelationshipRecord } from "../../lib/relationshipBridge";
import { Spinner } from "../primitives/Spinner";

export interface RelationshipGraphProps {
  sourceType: string;
  sourceId: string;
  sourceLabel?: string;
  relationships?: RelationshipRecord[];
  loading?: boolean;
  error?: string | null;
  onNavigate?: (type: string, id: string) => void;
  width?: number;
  height?: number;
}

interface GraphNode {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  relationshipType: string;
  isSource: boolean;
}

interface GraphEdge {
  from: string;
  to: string;
  label: string;
}

const NODE_RADIUS = 28;
const RING_RADIUS = 140;
const TYPE_COLORS: Record<string, string> = {
  ticket: "var(--op-info)",
  account: "var(--op-success)",
  contact: "var(--op-badge-purple)",
  project: "var(--op-warning)",
  "service-order": "var(--op-chart-6)",
  order: "var(--op-chart-7)",
  invoice: "var(--op-badge-purple)",
  contract: "var(--op-accent)",
  lead: "var(--op-chart-2)",
  opportunity: "var(--op-chart-1)",
  default: "var(--op-muted)",
};

function getTypeColor(type: string): string {
  return TYPE_COLORS[type?.toLowerCase()] ?? TYPE_COLORS.default;
}

function buildGraph(relationships: RelationshipRecord[], sourceType: string, sourceId: string, sourceLabel?: string): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const added = new Set<string>();

  const sourceKey = `${sourceType}:${sourceId}`;
  nodes.push({
    id: sourceKey,
    type: sourceType,
    label: sourceLabel ?? sourceId,
    x: 0, y: 0,
    relationshipType: "",
    isSource: true,
  });
  added.add(sourceKey);

  const ringNodes: Array<{ node: GraphNode; edge: GraphEdge }> = [];

  for (const rel of relationships) {
    const isSource = rel.sourceType === sourceType && rel.sourceId === sourceId;
    const relatedType = isSource ? rel.targetType : rel.sourceType;
    const relatedId = isSource ? rel.targetId : rel.sourceId;
    const nodeKey = `${relatedType}:${relatedId}`;

    if (!added.has(nodeKey)) {
      added.add(nodeKey);
      ringNodes.push({
        node: {
          id: nodeKey,
          type: relatedType,
          label: rel.label ?? relatedId,
          x: 0, y: 0,
          relationshipType: rel.relationshipType,
          isSource: false,
        },
        edge: {
          from: sourceKey,
          to: nodeKey,
          label: rel.relationshipType,
        },
      });
    }
  }

  // Position ring nodes in a circle
  const count = ringNodes.length;
  for (let i = 0; i < count; i++) {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    ringNodes[i].node.x = Math.cos(angle) * RING_RADIUS;
    ringNodes[i].node.y = Math.sin(angle) * RING_RADIUS;
    nodes.push(ringNodes[i].node);
    edges.push(ringNodes[i].edge);
  }

  return { nodes, edges };
}

export function RelationshipGraph({
  sourceType, sourceId, sourceLabel,
  relationships, loading, error,
  onNavigate,
  width = 600, height = 400,
}: RelationshipGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [pan, setPan] = useState({ x: width / 2, y: height / 2 - 40 });
  const [scale, setScale] = useState(1);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const panStart = useRef({ x: 0, y: 0 });
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const graph = useMemo(
    () => relationships ? buildGraph(relationships, sourceType, sourceId, sourceLabel) : { nodes: [], edges: [] },
    [relationships, sourceType, sourceId, sourceLabel],
  );

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setScale((s) => Math.max(0.2, Math.min(3, s * delta)));
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as SVGElement).closest("[data-node-id]")) return;
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    panStart.current = { ...pan };
  }, [pan]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setPan({ x: panStart.current.x + dx, y: panStart.current.y + dy });
  }, [dragging]);

  const handleMouseUp = useCallback(() => {
    setDragging(false);
  }, []);

  const edgePaths = useMemo(() => {
    return graph.edges.map((edge) => {
      const from = graph.nodes.find((n) => n.id === edge.from);
      const to = graph.nodes.find((n) => n.id === edge.to);
      if (!from || !to) return null;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const nx = dist === 0 ? 0 : dx / dist;
      const ny = dist === 0 ? 0 : dy / dist;
      const startX = from.x + nx * NODE_RADIUS;
      const startY = from.y + ny * NODE_RADIUS;
      const endX = to.x - nx * NODE_RADIUS;
      const endY = to.y - ny * NODE_RADIUS;
      const midX = (startX + endX) / 2;
      const midY = (startY + endY) / 2;
      return { edge, startX, startY, endX, endY, midX, midY };
    }).filter(Boolean);
  }, [graph]);

  if (loading) {
    return (
      <div style={{ width, height, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ width, height, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-action-danger)", fontSize: "var(--op-text-sm)" }}>
        {error}
      </div>
    );
  }

  if (!relationships || relationships.length === 0) {
    return (
      <div style={{ width, height, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-text-tertiary)", fontSize: "var(--op-text-sm)", fontStyle: "italic" }}>
        No relationships to display
      </div>
    );
  }

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      style={{ cursor: dragging ? "grabbing" : "grab", background: "var(--op-bg)", borderRadius: 8, border: "1px solid var(--op-border)", overflow: "hidden" }}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
        {/* Edges */}
        {edgePaths.map((ep) => {
          if (!ep) return null;
          const isHighlighted = !hoveredNode || hoveredNode === ep.edge.from || hoveredNode === ep.edge.to;
          return (
            <g key={`${ep.edge.from}-${ep.edge.to}`}>
              <line
                x1={ep.startX} y1={ep.startY} x2={ep.endX} y2={ep.endY}
                stroke={isHighlighted ? "var(--op-border)" : "var(--op-border-light)"}
                strokeWidth={isHighlighted ? 1.5 : 0.5}
                opacity={isHighlighted ? 1 : 0.2}
              />
              {/* Arrowhead */}
              <polygon
                points="-5,-4 5,0 -5,4"
                fill={isHighlighted ? "var(--op-border)" : "var(--op-border-light)"}
                opacity={isHighlighted ? 1 : 0.2}
                transform={`translate(${ep.endX}, ${ep.endY}) rotate(${Math.atan2(ep.endY - ep.startY, ep.endX - ep.startX) * 180 / Math.PI})`}
              />
              {/* Edge label */}
              <text
                x={ep.midX} y={ep.midY - 6}
                textAnchor="middle"
                fontSize={8}
                fill={isHighlighted ? "var(--op-text-tertiary)" : "transparent"}
                style={{ pointerEvents: "none" }}
              >
                {ep.edge.label}
              </text>
            </g>
          );
        })}

        {/* Nodes */}
        {graph.nodes.map((node) => {
          const isHovered = hoveredNode === node.id;
          const color = getTypeColor(node.type);
          return (
            <g
              key={node.id}
              data-node-id={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              style={{ cursor: node.isSource ? "default" : "pointer" }}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
              onClick={() => {
                if (!node.isSource && onNavigate) onNavigate(node.type, node.id.substring(node.id.indexOf(":") + 1));
              }}
            >
              {node.isSource ? (
                <>
                  <circle r={NODE_RADIUS + 4} fill="none" stroke={color} strokeWidth={2} strokeDasharray="4 3" opacity={0.5} />
                  <circle r={NODE_RADIUS} fill={color} opacity={0.15} stroke={color} strokeWidth={2} />
                  <circle r={8} fill={color} />
                </>
              ) : (
                <>
                  <rect
                    x={-NODE_RADIUS} y={-NODE_RADIUS}
                    width={NODE_RADIUS * 2} height={NODE_RADIUS * 2}
                    rx={8}
                    fill={isHovered ? `${color}22` : "var(--op-surface)"}
                    stroke={isHovered ? color : "var(--op-border)"}
                    strokeWidth={isHovered ? 2 : 1}
                    style={{ transition: "stroke 0.15s, fill 0.15s" }}
                  />
                  <rect
                    x={-NODE_RADIUS + 4} y={-NODE_RADIUS + 4}
                    width={NODE_RADIUS * 2 - 8} height={14}
                    rx={3}
                    fill={color}
                    opacity={0.2}
                  />
                  <text
                    x={0} y={-NODE_RADIUS + 13}
                    textAnchor="middle"
                    fontSize={7}
                    fontWeight={600}
                    fill={color}
                    style={{ pointerEvents: "none" }}
                  >
                    {node.type.toUpperCase()}
                  </text>
                </>
              )}
              <text
                x={0} y={node.isSource ? NODE_RADIUS + 16 : NODE_RADIUS + 14}
                textAnchor="middle"
                fontSize={node.isSource ? 11 : 10}
                fontWeight={node.isSource ? 700 : 500}
                fill="var(--op-text-primary)"
                style={{ pointerEvents: "none" }}
              >
                {node.label.length > 16 ? node.label.slice(0, 14) + "..." : node.label}
              </text>
            </g>
          );
        })}
      </g>

      {/* Zoom controls */}
      <g transform={`translate(${width - 40}, ${height - 80})`}>
        <rect x={-14} y={-14} width={28} height={28} rx={4} fill="var(--op-surface)" stroke="var(--op-border)" style={{ cursor: "pointer" }} onClick={() => setScale((s) => Math.min(3, s * 1.2))} />
        <text x={0} y={4} textAnchor="middle" fontSize={14} fill="var(--op-text-primary)" style={{ cursor: "pointer", userSelect: "none" }}>+</text>
        <rect x={-14} y={16} width={28} height={28} rx={4} fill="var(--op-surface)" stroke="var(--op-border)" style={{ cursor: "pointer" }} onClick={() => setScale((s) => Math.max(0.2, s / 1.2))} />
        <text x={0} y={34} textAnchor="middle" fontSize={14} fill="var(--op-text-primary)" style={{ cursor: "pointer", userSelect: "none" }}>-</text>
      </g>
    </svg>
  );
}
