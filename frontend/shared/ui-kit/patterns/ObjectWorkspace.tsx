import React, { useState, useMemo, useCallback } from "react";
import { ObjectHeader, type ObjectHeaderAction, type BreadcrumbItem } from "./ObjectHeader";
import { RelationshipGraphPanel } from "./RelationshipGraphPanel";
import { AIActionButton } from "./AIActionButton";
import { Button } from "../primitives/Button";
import { useObjectWorkspace } from "./useObjectWorkspace";
import { ResolvedPropertyValue } from "./PropertyRenderers";

export type FieldType =
  | "text" | "number" | "date" | "status" | "currency" | "user" | "boolean" | "select"
  | "multi_select" | "url" | "email" | "phone" | "relation" | "formula" | "rich_text" | "datetime";

export interface FieldDefinition {
  key: string;
  label: string;
  type: FieldType;
  render?: (value: unknown, record: Record<string, unknown>) => React.ReactNode;
}

export interface LifecycleState {
  state: string;
  label: string;
  color?: string;
}

export interface LifecycleTransition {
  from: string[];
  to: string;
  label: string;
}

export interface RelationshipType {
  type: string;
  label: string;
  targetType: string;
  cardinality: "one" | "many";
}

export interface TabConfig {
  id: string;
  label: string;
  component?: React.ComponentType<{ objectId: string; objectType: string; data: Record<string, unknown> }>;
  capability?: string;
}

export interface QuickActionConfig {
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "destructive";
  icon?: string;
  showInStates?: string[];
  onClick?: (objectId: string, currentState: string) => void;
}

export interface ObjectTypeConfig {
  type: string;
  label: string;
  pluralLabel: string;
  icon: string;
  capabilities: string[];
  apiEndpoint: string;
  fields: FieldDefinition[];
  lifecycleStates: LifecycleState[];
  transitions?: LifecycleTransition[];
  relationships?: RelationshipType[];
  tabs: TabConfig[];
  quickActions?: QuickActionConfig[];
}

export interface ObjectWorkspaceProps {
  objectType: string;
  objectId: string;
  config: ObjectTypeConfig;
  breadcrumbs?: BreadcrumbItem[];
  parentObjectType?: string;
  parentObjectId?: string;
  onNavigate?: (targetType: string, targetId: string) => void;
  onStateChange?: (objectId: string, newState: string) => void;
}

const CAPABILITY_TABS: Record<string, { id: string; label: string }> = {
  timeline: { id: "timeline", label: "Timeline" },
  comments: { id: "comments", label: "Comments" },
  attachments: { id: "attachments", label: "Attachments" },
  activities: { id: "activities", label: "Activities" },
  tasks: { id: "tasks", label: "Tasks" },
  "ai-insights": { id: "ai-insights", label: "AI Insights" },
  audit: { id: "audit", label: "Audit" },
};

function FieldRenderer({ field, value, record }: { field: FieldDefinition; value: unknown; record: Record<string, unknown> }) {
  if (field.render) {
    return <>{field.render(value, record)}</>;
  }

  return <ResolvedPropertyValue value={value} fieldConfig={field} />;
}

function DetailFields({ fields, data }: { fields: FieldDefinition[]; data: Record<string, unknown> }) {
  const gridStyle: React.CSSProperties = {
    display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(14rem, 1fr))",
    gap: "var(--op-space-4) var(--op-space-6)",
    padding: "var(--op-space-4) var(--op-space-6)",
  };

  return (
    <div style={gridStyle}>
      {fields.map((field) => (
        <FieldRenderer key={field.key} field={field} value={data[field.key]} record={data} />
      ))}
    </div>
  );
}

function getApplicableQuickActions(actions: QuickActionConfig[] | undefined, currentState: string): QuickActionConfig[] {
  if (!actions) return [];
  return actions.filter((a) => {
    if (!a.showInStates || a.showInStates.length === 0) return true;
    return a.showInStates.includes(currentState);
  });
}

function PlaceholderTab({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem", color: "var(--op-text-tertiary)", fontSize: "var(--op-text-sm)" }}>
      {label} content
    </div>
  );
}

export function ObjectWorkspace({
  objectType, objectId, config,
  breadcrumbs, parentObjectType,
  onNavigate,
}: ObjectWorkspaceProps) {
  const { data, isLoading, error, refetch } = useObjectWorkspace<Record<string, unknown>>(objectId, config.apiEndpoint);
  const [activeTab, setActiveTab] = useState("details");

  const currentState: string = useMemo(() => {
    if (!data) return "";
    const stateField = config.fields.find((f) => f.type === "status");
    return stateField ? String(data[stateField.key] ?? "") : "";
  }, [data, config.fields]);

  const availableTabs = useMemo(() => {
    const tabs: Array<{ id: string; label: string; capability?: string }> = [
      { id: "details", label: "Details" },
    ];

    for (const cap of config.capabilities) {
      const capTab = CAPABILITY_TABS[cap];
      if (capTab) {
        tabs.push({ ...capTab, capability: cap });
      }
    }

    if (config.relationships && config.relationships.length > 0) {
      tabs.push({ id: "relationships", label: "Relationships" });
    }

    for (const customTab of config.tabs) {
      if (!tabs.some((t) => t.id === customTab.id)) {
        tabs.push(customTab);
      }
    }

    return tabs;
  }, [config.capabilities, config.relationships, config.tabs]);

  const statusInfo = useMemo(() => {
    if (!data || !currentState) return undefined;
    const stateDef = config.lifecycleStates.find((s) => s.state === currentState);
    return {
      label: stateDef?.label ?? currentState,
      color: (stateDef?.color ?? getDefaultStatusColor(currentState)) as "green" | "yellow" | "red" | "blue" | "gray",
    };
  }, [data, currentState, config.lifecycleStates]);

  const quickActions = useMemo(() => {
    return getApplicableQuickActions(config.quickActions, currentState);
  }, [config.quickActions, currentState]);

  const overflowActions: ObjectHeaderAction[] = useMemo(() => {
    return quickActions
      .filter((a) => a.variant !== "primary")
      .map((a) => ({
        id: a.id,
        label: a.label,
        variant: a.variant as "primary" | "secondary" | "destructive" | undefined,
        onClick: () => a.onClick?.(objectId, currentState),
      }));
  }, [quickActions, objectId, currentState]);

  const primaryAction: ObjectHeaderAction | undefined = useMemo(() => {
    const primary = quickActions.find((a) => a.variant === "primary");
    if (!primary) return undefined;
    return {
      id: primary.id,
      label: primary.label,
      variant: "primary",
      onClick: () => primary.onClick?.(objectId, currentState),
    };
  }, [quickActions, objectId, currentState]);

  const handleTabChange = useCallback((tabId: string) => {
    setActiveTab(tabId);
  }, []);

  const renderTabContent = useCallback(() => {
    if (activeTab === "details") {
      return <DetailFields fields={config.fields} data={data ?? {}} />;
    }

    if (activeTab === "relationships") {
      return (
        <div style={{ padding: "var(--op-space-4) var(--op-space-6)" }}>
          <RelationshipGraphPanel
            sourceType={objectType}
            sourceId={objectId}
            title="Relationships"
            onNavigate={onNavigate}
          />
        </div>
      );
    }

    if (activeTab === "ai-insights") {
      return (
        <div style={{ padding: "var(--op-space-4) var(--op-space-6)", display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
          <AIActionButton
            actionId={`${objectType}-analyze`}
            defaultInput={`Analyze this ${config.label}: ${JSON.stringify(data)}`}
            context={{ objectType, objectId, data }}
            label="Analyze with AI"
            variant="primary"
          />
        </div>
      );
    }

    const customTab = config.tabs.find((t) => t.id === activeTab);
    if (customTab?.component) {
      const TabComponent = customTab.component;
      return <TabComponent objectId={objectId} objectType={objectType} data={data ?? {}} />;
    }

    const capDef = Object.values(CAPABILITY_TABS).find((t) => t.id === activeTab);
    return <PlaceholderTab label={capDef?.label ?? activeTab} />;
  }, [activeTab, config, data, objectType, objectId, onNavigate]);

  const tabNavItems = useMemo(() => {
    return availableTabs.map((tab) => ({
      id: tab.id,
      label: tab.label,
    }));
  }, [availableTabs]);

  const objectName: string = useMemo(() => {
    const nameField = config.fields.find((f) => f.key === "name" || f.key === "title" || f.key === "label");
    if (nameField && data) return String(data[nameField.key] ?? "");
    return `${config.label} ${objectId}`;
  }, [config, data, objectId]);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--op-bg)" }}>
        <div style={{ padding: "var(--op-space-6)", display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} style={{
              height: i === 0 ? "2rem" : "1rem",
              width: i === 0 ? "16rem" : "100%",
              borderRadius: "var(--op-radius-md)",
              background: "linear-gradient(90deg, var(--op-bg) 25%, var(--op-border-light) 50%, var(--op-bg) 75%)",
              backgroundSize: "200% 100%",
              animation: "op-shimmer 1.5s ease-in-out infinite",
            }} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--op-bg)" }}>
        <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <div style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, color: "var(--op-action-danger)", marginBottom: "var(--op-space-2)" }}>
            Failed to load {config.label}
          </div>
          <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text-tertiary)", marginBottom: "var(--op-space-4)" }}>
            {error.message ?? "An unexpected error occurred"}
          </div>
          <Button variant="secondary" size="sm" onClick={refetch}>Retry</Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--op-bg)" }}>
        <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <div style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, color: "var(--op-text-secondary)", marginBottom: "var(--op-space-2)" }}>
            {config.label} not found
          </div>
          <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text-tertiary)" }}>
            The requested {config.label.toLowerCase()} does not exist or has been removed.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--op-bg)" }}>
      <ObjectHeader
        icon={config.icon}
        name={objectName}
        objectId={objectId}
        status={statusInfo}
        owner={data.owner ? String(data.owner) : undefined}
        createdDate={data.createdAt ? String(data.createdAt) : data.createdDate ? String(data.createdDate) : undefined}
        updatedDate={data.updatedAt ? String(data.updatedAt) : data.updatedDate ? String(data.updatedDate) : undefined}
        breadcrumbs={breadcrumbs}
        primaryAction={primaryAction}
        overflowActions={overflowActions}
        parentLabel={parentObjectType ? `in ${parentObjectType}` : undefined}
      />

      {/* Tab navigation */}
      <div style={{
        display: "flex", gap: 0,
        padding: "0 var(--op-space-6)",
        background: "var(--op-surface)",
        borderBottom: "1px solid var(--op-border-light)",
        overflowX: "auto",
      }}>
        {tabNavItems.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            style={{
              display: "inline-flex", alignItems: "center", gap: "var(--op-space-1-5)",
              padding: "var(--op-space-2-5) var(--op-space-3)",
              fontSize: "var(--op-text-sm)", fontWeight: activeTab === tab.id ? 600 : 400,
              color: activeTab === tab.id ? "var(--op-accent)" : "var(--op-text-secondary)",
              borderBottom: activeTab === tab.id ? "2px solid var(--op-accent)" : "2px solid transparent",
              background: "none", borderTop: "none", borderLeft: "none", borderRight: "none",
              cursor: "pointer", whiteSpace: "nowrap",
              transition: "color 0.15s, border-color 0.15s",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Quick action bar */}
      {quickActions.length > 0 && (
        <div style={{
          display: "flex", alignItems: "center", gap: "var(--op-space-2)",
          padding: "var(--op-space-2) var(--op-space-6)",
          background: "var(--op-surface)", borderBottom: "1px solid var(--op-border-light)",
        }}>
          {quickActions.map((action) => (
            <Button
              key={action.id}
              variant={action.variant === "primary" ? "primary" : action.variant === "destructive" ? "destructive" : "secondary"}
              size="xs"
              onClick={() => action.onClick?.(objectId, currentState)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}

      {/* Tab content */}
      <div style={{ flex: 1, overflow: "auto" }}>
        {renderTabContent()}
      </div>
    </div>
  );
}

function getDefaultStatusColor(state: string): string {
  const map: Record<string, string> = {
    active: "green", inactive: "gray", draft: "yellow", pending: "yellow",
    approved: "green", rejected: "red", archived: "gray", closed: "gray",
    open: "blue", new: "blue", won: "green", lost: "red", critical: "red",
  };
  return map[state.toLowerCase()] ?? "gray";
}

export type { ObjectTabConfig } from "../layout/ObjectWorkspace";
