import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSavedViews, useCreateSavedView, useUpdateSavedView, useDeleteSavedView } from "../hooks";

interface SavedView {
  id: string;
  entity_type: string;
  name: string;
  filters: Record<string, unknown>;
  sort: unknown;
  columns: unknown;
  is_default: boolean;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

const ENTITY_TYPES = [
  { value: "accounts", label: "Accounts", color: "var(--op-info)" },
  { value: "contacts", label: "Contacts", color: "var(--op-accent)" },
  { value: "deals", label: "Deals", color: "var(--op-success)" },
  { value: "leads", label: "Leads", color: "var(--op-warning)" },
  { value: "activities", label: "Activities", color: "var(--op-secondary)" },
];

function EntityIcon({ type }: { type: string }) {
  const color = ENTITY_TYPES.find(e => e.value === type)?.color || "var(--op-muted)";
  const svg = {
    accounts: "M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11m16-11v11M8 14v3m4-3v3m4-3v3",
    contacts: "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
    deals: "M12 2l3 7h7l-5.5 4.5L19 21l-7-4.5L5 21l2.5-7.5L2 9h7z",
    leads: "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zM7 10h10v2H7v-2zm0 4h6v2H7v-2zm0-8h10v2H7V6z",
    activities: "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zM7 10h10v2H7v-2zm0 4h6v2H7v-2zm0-8h10v2H7V6z",
  }[type] || "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-2-3.5l6-4.5-6-4.5v9z";
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={svg} />
    </svg>
  );
}

function countKeys(obj: unknown): number {
  if (typeof obj === "object" && obj !== null) return Object.keys(obj).length;
  return 0;
}

function arrLen(obj: unknown): number {
  if (Array.isArray(obj)) return obj.length;
  return 0;
}

interface CreateViewModalProps {
  onClose: () => void;
  onSave: (data: Record<string, unknown>) => void;
  isPending: boolean;
}

function CreateViewModal({ onClose, onSave, isPending }: CreateViewModalProps) {
  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState("accounts");
  const [isDefault, setIsDefault] = useState(false);
  const [isShared, setIsShared] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !entityType) return;
    onSave({ entityType, name: name.trim(), filters: {}, sort: [], columns: [], isDefault, isShared });
  }

  return (
    <div className="op-overlay" onClick={onClose}>
      <div className="op-section-card" style={{ maxWidth: 480, width: "100%" }} onClick={e => e.stopPropagation()}>
        <div className="op-section-card__header">
          <h2>New Saved View</h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Close</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="op-form-field" style={{ marginBottom: "1rem" }}>
            <label className="op-form-field__label">View Name</label>
            <input className="op-input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Active Accounts" required />
          </div>
          <div className="op-form-field" style={{ marginBottom: "1rem" }}>
            <label className="op-form-field__label">Entity Type</label>
            <select className="op-select" value={entityType} onChange={e => setEntityType(e.target.value)}>
              {ENTITY_TYPES.map(et => <option key={et.value} value={et.value}>{et.label}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", gap: "1.5rem", marginBottom: "1rem" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.875rem", cursor: "pointer" }}>
              <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} />
              <span>Set as default</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.875rem", cursor: "pointer" }}>
              <input type="checkbox" checked={isShared} onChange={e => setIsShared(e.target.checked)} />
              <span>Share with team</span>
            </label>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
              {isPending ? "Creating\u2026" : "Create View"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SkeletonGrid() {
  const skeletonBlock: React.CSSProperties = {
    height: 14,
    background: "var(--op-bg-subtle)",
    borderRadius: "var(--op-radius-sm)",
    marginBottom: 12,
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "var(--space-4)" }}>
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
          <div style={{ ...skeletonBlock, width: "65%", height: 20 }} />
          <div style={{ ...skeletonBlock, width: "45%" }} />
          <div style={{ ...skeletonBlock, width: "80%" }} />
        </div>
      ))}
    </div>
  );
}

export default function SavedViews() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [entityFilter, setEntityFilter] = useState<string>();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDefault, setEditDefault] = useState(false);
  const [editShared, setEditShared] = useState(false);

  const { data: rawViews = [], isLoading, error, refetch } = useSavedViews(entityFilter);
  const views = rawViews as SavedView[];
  const createMutation = useCreateSavedView();
  const updateMutation = useUpdateSavedView();
  const deleteMutation = useDeleteSavedView();

  const grouped = useMemo(() => {
    const map: Record<string, SavedView[]> = {};
    for (const v of views) {
      const et = v.entity_type || "other";
      if (!map[et]) map[et] = [];
      map[et].push(v);
    }
    return map;
  }, [views]);

  const orderedGroups = useMemo(() => {
    const order = ENTITY_TYPES.map(e => e.value).filter(et => grouped[et]);
    const others = Object.keys(grouped).filter(et => !ENTITY_TYPES.some(e => e.value === et));
    return [...order, ...others];
  }, [grouped]);

  function startEdit(view: SavedView) {
    setEditingId(view.id);
    setEditName(view.name);
    setEditDefault(view.is_default);
    setEditShared(view.is_shared);
  }

  function saveEdit(view: SavedView) {
    if (!editName.trim()) return;
    updateMutation.mutate(
      { id: view.id, name: editName.trim(), isDefault: editDefault, isShared: editShared },
      { onSuccess: () => setEditingId(null) },
    );
  }

  function applyView(view: SavedView) {
    const routeMap: Record<string, string> = {
      accounts: "/crm/accounts",
      contacts: "/crm/contacts",
      deals: "/crm/pipeline",
      leads: "/crm/leads",
      activities: "/crm/activities",
    };
    navigate(routeMap[view.entity_type] || "/crm");
  }

  function toggleShare(view: SavedView) {
    updateMutation.mutate({ id: view.id, isShared: !view.is_shared });
  }

  function duplicateView(view: SavedView) {
    createMutation.mutate({
      entityType: view.entity_type,
      name: `${view.name} (Copy)`,
      filters: view.filters,
      sort: view.sort,
      columns: view.columns,
      isDefault: false,
      isShared: false,
    });
  }

  function confirmDelete(view: SavedView) {
    if (window.confirm(`Delete saved view "${view.name}"?`)) {
      deleteMutation.mutate(view.id);
    }
  }

  function getEntityLabel(type: string) {
    return ENTITY_TYPES.find(et => et.value === type)?.label || type;
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.nav.savedViews", "Saved Views")}</h1>
          <p className="op-page-subtitle">Manage and apply saved filter views across CRM entities</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowCreate(true)}>
            + New View
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.25rem", marginBottom: "var(--space-6)", flexWrap: "wrap" }}>
        <button
          className={`op-btn op-btn--ghost op-btn--sm${!entityFilter ? " op-btn--active" : ""}`}
          onClick={() => setEntityFilter(undefined)}
        >
          All
        </button>
        {ENTITY_TYPES.map(et => (
          <button
            key={et.value}
            className={`op-btn op-btn--ghost op-btn--sm${entityFilter === et.value ? " op-btn--active" : ""}`}
            onClick={() => setEntityFilter(et.value)}
          >
            <EntityIcon type={et.value} />
            <span style={{ marginLeft: 4 }}>{et.label}</span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <SkeletonGrid />
      ) : error ? (
        <div className="op-section-card" style={{ padding: "var(--space-12)", textAlign: "center" }}>
          <p style={{ color: "var(--op-danger)", marginBottom: "1rem" }}>Failed to load saved views</p>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => refetch()}>Retry</button>
        </div>
      ) : views.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--space-12)", textAlign: "center" }}>
          <p style={{ color: "var(--op-muted)", marginBottom: "0.5rem" }}>No saved views yet.</p>
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>Create your first view to save time.</p>
          <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "1rem" }} onClick={() => setShowCreate(true)}>
            Create Saved View
          </button>
        </div>
      ) : (
        orderedGroups.map(et => (
          <div key={et} style={{ marginBottom: "var(--space-8)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "var(--space-4)" }}>
              <EntityIcon type={et} />
              <h2 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--op-heading)" }}>
                {getEntityLabel(et)}
                <span style={{ color: "var(--op-muted)", fontWeight: 400, marginLeft: "0.5rem" }}>({grouped[et].length})</span>
              </h2>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "var(--space-4)" }}>
              {grouped[et].map(view => (
                <div key={view.id} className="op-section-card" style={{ padding: "var(--space-4)" }}>
                  {editingId === view.id ? (
                    <div>
                      <input
                        className="op-input"
                        value={editName}
                        onChange={e => setEditName(e.target.value)}
                        style={{ marginBottom: "0.75rem", fontWeight: 600 }}
                        autoFocus
                      />
                      <div style={{ display: "flex", gap: "1rem", marginBottom: "0.75rem" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.8125rem", cursor: "pointer" }}>
                          <input type="checkbox" checked={editDefault} onChange={e => setEditDefault(e.target.checked)} />
                          Default
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.8125rem", cursor: "pointer" }}>
                          <input type="checkbox" checked={editShared} onChange={e => setEditShared(e.target.checked)} />
                          Shared
                        </label>
                      </div>
                      <div style={{ display: "flex", gap: "0.5rem" }}>
                        <button
                          className="op-btn op-btn--primary op-btn--sm"
                          onClick={() => saveEdit(view)}
                          disabled={updateMutation.isPending}
                        >
                          Save
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditingId(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                        <strong style={{ fontSize: "0.9375rem" }}>{view.name}</strong>
                        <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0, marginLeft: "0.5rem" }}>
                          {view.is_default && <span className="op-badge op-badge--primary">Default</span>}
                          {view.is_shared && <span className="op-badge">Shared</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginBottom: "0.75rem" }}>
                        {countKeys(view.filters) > 0 && <span>{countKeys(view.filters)} filter{countKeys(view.filters) > 1 ? "s" : ""}\u00a0\u00b7\u00a0</span>}
                        {arrLen(view.sort) > 0 && <span>Sorted\u00a0\u00b7\u00a0</span>}
                        {arrLen(view.columns) > 0 && <span>{arrLen(view.columns)} column{arrLen(view.columns) > 1 ? "s" : ""}</span>}
                        {countKeys(view.filters) === 0 && arrLen(view.sort) === 0 && arrLen(view.columns) === 0 && <span>No filters configured</span>}
                      </div>
                      <div style={{ display: "flex", gap: "0.375rem", flexWrap: "wrap" }}>
                        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => applyView(view)}>Apply</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => startEdit(view)}>Edit</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => toggleShare(view)}>
                          {view.is_shared ? "Unshare" : "Share"}
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => duplicateView(view)}>Duplicate</button>
                        <button
                          className="op-btn op-btn--ghost op-btn--sm"
                          style={{ color: "var(--op-danger)" }}
                          onClick={() => confirmDelete(view)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {showCreate && (
        <CreateViewModal
          onClose={() => setShowCreate(false)}
          onSave={(data) => {
            createMutation.mutate(data, {
              onSuccess: () => setShowCreate(false),
            });
          }}
          isPending={createMutation.isPending}
        />
      )}
    </div>
  );
}
