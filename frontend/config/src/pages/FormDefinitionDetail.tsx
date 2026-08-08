import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useListCustomFields } from "@workspace/api-client-react";
import type { CustomField } from "@workspace/api-client-react";
import FormRenderer from "@shared/components/forms/FormRenderer";
import { ArrowLeft, ChevronUp, ChevronDown, Plus, Trash2, Save, X as XIcon, Loader2 } from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FieldGroupMember {
  id: string;
  customFieldId: string;
  sortOrder: number;
}

interface FieldGroup {
  id: string;
  name: string;
  sortOrder: number;
  members: FieldGroupMember[];
}

interface FormDetail {
  id: string;
  name: string;
  description?: string;
  entityType?: string;
  status: string;
  fieldGroups: FieldGroup[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

async function fetchForm(formId: string): Promise<FormDetail> {
  return customFetch(`/api/config/forms/${formId}`);
}

async function createFieldGroup(formId: string, name: string, sortOrder: number): Promise<FieldGroup> {
  return customFetch(`/api/config/forms/${formId}/field-groups`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, sortOrder, members: [] }),
  });
}

async function updateFieldGroup(formId: string, groupId: string, data: { name?: string; sortOrder?: number; members?: { customFieldId: string; sortOrder: number }[] }): Promise<FieldGroup> {
  return customFetch(`/api/config/forms/${formId}/field-groups/${groupId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

async function deleteFieldGroup(formId: string, groupId: string): Promise<void> {
  await customFetch(`/api/config/forms/${formId}/field-groups/${groupId}`, {
    method: "DELETE",
  });
}

async function publishForm(formId: string): Promise<FormDetail> {
  return customFetch(`/api/config/forms/${formId}/publish`, {
    method: "POST",
  });
}

// ---------------------------------------------------------------------------
// Field picker
// ---------------------------------------------------------------------------

interface FieldPickerProps {
  fields: CustomField[];
  existingIds: Set<string>;
  onAdd: (field: CustomField) => void;
  onClose: () => void;
}

function FieldPicker({ fields, existingIds, onAdd, onClose }: FieldPickerProps) {
  const [search, setSearch] = useState("");
  const filtered = fields.filter(f =>
    !existingIds.has(f.id) &&
    (f.fieldName.toLowerCase().includes(search.toLowerCase()) ||
      f.entityType.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="op-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="field-picker-title">
      <div className="op-modal op-modal--md">
        <div className="op-modal-header">
          <h3 id="field-picker-title" className="op-modal-title">Add Field</h3>
          <button className="op-modal-close" onClick={onClose}>
            <XIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="op-modal-body">
          <input
            className="op-input"
            placeholder="Search fields…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
          <div className="op-field-picker-list">
            {filtered.length === 0 ? (
              <p className="op-field-picker-empty">No available fields</p>
            ) : (
              filtered.map(f => (
                <button
                  key={f.id}
                  className="op-field-picker-item"
                  onClick={() => { onAdd(f); onClose(); }}
                >
                  <span className="op-field-picker-name">{f.fieldName}</span>
                  <span className="op-field-picker-meta">{f.entityType} · {f.dataType}</span>
                </button>
              ))
            )}
          </div>
        </div>
        <div className="op-modal-footer">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Field group editor
// ---------------------------------------------------------------------------

interface GroupEditorProps {
  group: FieldGroup;
  allFields: CustomField[];
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onAddField: (field: CustomField) => void;
  onRemoveField: (memberId: string) => void;
  onMoveFieldUp: (idx: number) => void;
  onMoveFieldDown: (idx: number) => void;
}

function GroupEditor({
  group, allFields, isFirst, isLast,
  onMoveUp, onMoveDown, onRename, onDelete,
  onAddField, onRemoveField, onMoveFieldUp, onMoveFieldDown,
}: GroupEditorProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(group.name);
  const [showPicker, setShowPicker] = useState(false);

  const existingIds = new Set(group.members.map(m => m.customFieldId));
  const sortedMembers = [...group.members].sort((a, b) => a.sortOrder - b.sortOrder);

  function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    onRename(nameInput);
    setEditingName(false);
  }

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-filter-bar op-filter-bar--compact" style={{ marginBottom: "var(--op-space-3)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={onMoveUp} disabled={isFirst} title="Move group up">
            <ChevronUp className="w-4 h-4" />
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={onMoveDown} disabled={isLast} title="Move group down">
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
        {editingName ? (
          <form onSubmit={handleRenameSubmit} className="op-filter-bar" style={{ flex: 1 }}>
            <input className="op-input" value={nameInput} onChange={e => setNameInput(e.target.value)} autoFocus required style={{ flex: 1 }} />
            <button type="submit" className="op-btn op-btn--primary op-btn--sm">Save</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditingName(false)}>Cancel</button>
          </form>
        ) : (
          <>
            <h3 className="op-section-card__title" style={{ flex: 1, margin: 0 }}>{group.name}</h3>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setNameInput(group.name); setEditingName(true); }}>Rename</button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowPicker(true)}>
              <Plus className="w-4 h-4 mr-1" />
              Add Field
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm op-btn--destructive" onClick={onDelete}>
              <Trash2 className="w-4 h-4 mr-1" />
              Delete Group
            </button>
          </>
        )}
      </div>

      {sortedMembers.length === 0 ? (
        <p className="op-text-muted" style={{ fontSize: "0.875rem", margin: 0 }}>No fields in this group.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
          {sortedMembers.map((member, idx) => {
            const field = allFields.find(f => f.id === member.customFieldId);
            return (
              <div key={member.id} className="op-filter-bar" style={{ padding: "var(--op-space-2) var(--op-space-3)", background: "var(--op-gray-50)", borderRadius: "var(--op-radius-lg)" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={() => onMoveFieldUp(idx)} disabled={idx === 0}>
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={() => onMoveFieldDown(idx)} disabled={idx === sortedMembers.length - 1}>
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
                <span style={{ flex: 1, fontWeight: 500 }}>{field?.fieldName ?? member.customFieldId}</span>
                {field && <span className="op-badge op-badge--neutral">{field.dataType}</span>}
                <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon op-btn--destructive" onClick={() => onRemoveField(member.id)}>
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {showPicker && (
        <FieldPicker
          fields={allFields}
          existingIds={existingIds}
          onAdd={onAddField}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function FormDefinitionDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: form, isLoading, error } = useQuery({
    queryKey: [`/api/config/forms`, id],
    queryFn: () => fetchForm(id!),
    enabled: !!id,
  });

  const { data: allFields = [] } = useListCustomFields("all");

  // Local editable state for groups (for live preview)
  const [groups, setGroups] = useState<FieldGroup[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishedConfirm, setPublishedConfirm] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [showAddGroup, setShowAddGroup] = useState(false);

  useEffect(() => {
    if (form) {
      setGroups(
        [...(form.fieldGroups ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
      );
    }
  }, [form]);

  const saveGroup = useCallback(async (formId: string, group: FieldGroup): Promise<FieldGroup> => {
    return updateFieldGroup(formId, group.id, {
      name: group.name,
      sortOrder: group.sortOrder,
      members: group.members.map(m => ({ customFieldId: m.customFieldId, sortOrder: m.sortOrder })),
    });
  }, []);

  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !newGroupName.trim()) return;
    setIsSaving(true);
    try {
      const newGroup = await createFieldGroup(id, newGroupName.trim(), groups.length);
      setGroups(prev => [...prev, { ...newGroup, members: [] }]);
      setNewGroupName("");
      setShowAddGroup(false);
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteGroup(groupId: string) {
    if (!id) return;
    setIsSaving(true);
    try {
      await deleteFieldGroup(id, groupId);
      setGroups(prev => prev.filter(g => g.id !== groupId));
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRenameGroup(groupId: string, name: string) {
    if (!id) return;
    setIsSaving(true);
    try {
      const updated = await updateFieldGroup(id, groupId, { name });
      setGroups(prev => prev.map(g => g.id === groupId ? { ...g, name: updated.name } : g));
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleMoveGroup(groupId: string, direction: "up" | "down") {
    if (!id) return;
    const idx = groups.findIndex(g => g.id === groupId);
    if (idx < 0) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= groups.length) return;

    const next = [...groups];
    const tmp = next[idx]!.sortOrder;
    next[idx] = { ...next[idx]!, sortOrder: next[swapIdx]!.sortOrder };
    next[swapIdx] = { ...next[swapIdx]!, sortOrder: tmp };
    [next[idx], next[swapIdx]] = [next[swapIdx]!, next[idx]!];
    setGroups(next);

    setIsSaving(true);
    try {
      await Promise.all([saveGroup(id, next[idx]!), saveGroup(id, next[swapIdx]!)]);
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAddField(groupId: string, field: CustomField) {
    if (!id) return;
    const group = groups.find(g => g.id === groupId);
    if (!group) return;
    const newMember: FieldGroupMember = {
      id: `temp-${Date.now()}`,
      customFieldId: field.id,
      sortOrder: group.members.length,
    };
    const updatedGroup = { ...group, members: [...group.members, newMember] };
    setGroups(prev => prev.map(g => g.id === groupId ? updatedGroup : g));

    setIsSaving(true);
    try {
      const saved = await saveGroup(id, updatedGroup);
      setGroups(prev => prev.map(g => g.id === groupId ? { ...saved, members: (saved as FieldGroup).members ?? [] } : g));
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemoveField(groupId: string, memberId: string) {
    if (!id) return;
    const group = groups.find(g => g.id === groupId);
    if (!group) return;
    const updatedGroup = { ...group, members: group.members.filter(m => m.id !== memberId) };
    setGroups(prev => prev.map(g => g.id === groupId ? updatedGroup : g));

    setIsSaving(true);
    try {
      await saveGroup(id, updatedGroup);
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleMoveField(groupId: string, idx: number, direction: "up" | "down") {
    if (!id) return;
    const group = groups.find(g => g.id === groupId);
    if (!group) return;
    const sorted = [...group.members].sort((a, b) => a.sortOrder - b.sortOrder);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;

    const tmp = sorted[idx]!.sortOrder;
    sorted[idx] = { ...sorted[idx]!, sortOrder: sorted[swapIdx]!.sortOrder };
    sorted[swapIdx] = { ...sorted[swapIdx]!, sortOrder: tmp };
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx]!, sorted[idx]!];

    const updatedGroup = { ...group, members: sorted };
    setGroups(prev => prev.map(g => g.id === groupId ? updatedGroup : g));

    setIsSaving(true);
    try {
      await saveGroup(id, updatedGroup);
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
    } finally {
      setIsSaving(false);
    }
  }

  async function handlePublish() {
    if (!id) return;
    setIsPublishing(true);
    try {
      await publishForm(id);
      qc.invalidateQueries({ queryKey: [`/api/config/forms`, id] });
      setPublishedConfirm(true);
      setTimeout(() => setPublishedConfirm(false), 4000);
    } finally {
      setIsPublishing(false);
    }
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (error || !form) return (
    <div className="op-page">
      <p className="op-text-danger">Failed to load form.</p>
      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>
        <ArrowLeft className="w-4 h-4 mr-1" /> Back
      </button>
    </div>
  );

  const isPublished = form.status === "published";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "var(--op-space-2)" }}>
            <ArrowLeft className="w-4 h-4 mr-1" /> Forms
          </button>
          <h1 className="op-page-title">{form.name}</h1>
          <p className="op-page-subtitle">
            <span className={`op-badge ${isPublished ? "op-badge--success" : "op-badge--neutral"}`} style={{ marginRight: "var(--op-space-2)" }}>
              {form.status}
            </span>
            {form.entityType && <span className="op-text-muted">Entity: {form.entityType}</span>}
          </p>
        </div>
        <div className="op-header-actions">
          {isSaving && <span className="op-text-muted" style={{ fontSize: "0.875rem" }}>Saving…</span>}
          {!isPublished && (
            <button className="op-btn op-btn--primary" onClick={handlePublish} disabled={isPublishing}>
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Publishing…
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Publish Form
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {publishedConfirm && (
        <div className="op-alert op-alert--success" style={{ marginBottom: "var(--op-space-4)" }}>
          Form published successfully. It is now active across all modules.
        </div>
      )}

      <div className="op-detail-grid" style={{ alignItems: "start" }}>
        {/* Editor panel */}
        <div>
          <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-4)" }}>
            <h2 className="op-section-card__title">{t('config.formDetail')}</h2>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAddGroup(true)}>
              <Plus className="w-4 h-4 mr-1" />
              Add Group
            </button>
          </div>

          {showAddGroup && (
            <form className="op-section-card" onSubmit={handleAddGroup} style={{ marginBottom: "var(--op-space-4)" }}>
              <div className="op-form-grid op-form-grid--2">
                <div className="op-form-field">
                  <label className="op-form-label">Group Name</label>
                  <input
                    className="op-input"
                    value={newGroupName}
                    onChange={e => setNewGroupName(e.target.value)}
                    placeholder="e.g. Contact Details"
                    autoFocus
                    required
                  />
                </div>
              </div>
              <div className="op-modal-footer" style={{ marginTop: "var(--op-space-3)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isSaving}>Add</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddGroup(false)}>Cancel</button>
              </div>
            </form>
          )}

          {groups.length === 0 ? (
            <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>
              No field groups yet. Add a group to start building your form.
            </div>
          ) : (
            groups.map((group, idx) => (
              <GroupEditor
                key={group.id}
                group={group}
                allFields={allFields as CustomField[]}
                isFirst={idx === 0}
                isLast={idx === groups.length - 1}
                onMoveUp={() => handleMoveGroup(group.id, "up")}
                onMoveDown={() => handleMoveGroup(group.id, "down")}
                onRename={name => handleRenameGroup(group.id, name)}
                onDelete={() => handleDeleteGroup(group.id)}
                onAddField={field => handleAddField(group.id, field)}
                onRemoveField={memberId => handleRemoveField(group.id, memberId)}
                onMoveFieldUp={fieldIdx => handleMoveField(group.id, fieldIdx, "up")}
                onMoveFieldDown={fieldIdx => handleMoveField(group.id, fieldIdx, "down")}
              />
            ))
          )}
        </div>

        {/* Live preview panel */}
        <div style={{ position: "sticky", top: "var(--op-space-4)" }}>
          <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-4)" }}>
            <h2 className="op-section-card__title">Live Preview</h2>
          </div>
          <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
            {groups.length === 0 ? (
              <p className="op-text-muted" style={{ textAlign: "center" }}>
                Add field groups to see a preview.
              </p>
            ) : (
              <FormRenderer
                formId={form.id}
                readOnly
                onSubmit={async () => {}}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
