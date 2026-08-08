import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description?: string;
  sortOrder: number;
  articleCount?: number;
  children?: Category[];
}

function slugify(name: string) {
  return name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

function buildTree(flat: Category[]): Category[] {
  const map = new Map(flat.map(c => [c.id, { ...c, children: [] as Category[] }]));
  const roots: Category[] = [];
  map.forEach(c => {
    if (c.parentId && map.has(c.parentId)) {
      map.get(c.parentId)!.children!.push(c);
    } else {
      roots.push(c);
    }
  });
  return roots;
}

function CategoryRow({
  category,
  depth,
  onEdit,
  onDelete,
  onAddChild,
}: {
  category: Category;
  depth: number;
  onEdit: (c: Category) => void;
  onDelete: (id: string) => void;
  onAddChild: (parentId: string) => void;
}) {
  return (
    <>
      <tr>
        <td style={{ paddingLeft: `${depth * 24 + 12}px` }}>
          <span style={{ fontWeight: 600 }}>{category.name}</span>
          {category.description && (
            <p className="op-text-sm op-text-muted" style={{ margin: "2px 0 0" }}>{category.description}</p>
          )}
        </td>
        <td>
          <span className="op-badge op-badge--gray">{category.articleCount ?? 0} articles</span>
        </td>
        <td>
          <div className="op-inline op-inline--gap-md">
            {depth < 2 && (
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => onAddChild(category.id)}>
                + Sub-category
              </button>
            )}
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => onEdit(category)}>Edit</button>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              style={{ color: "var(--op-danger)" }}
              onClick={() => onDelete(category.id)}
            >
              Delete
            </button>
          </div>
        </td>
      </tr>
      {(Array.isArray(category.children) ? category.children : []).map(child => (
        <CategoryRow
          key={child.id}
          category={child}
          depth={depth + 1}
          onEdit={onEdit}
          onDelete={onDelete}
          onAddChild={onAddChild}
        />
      ))}
    </>
  );
}

export default function CategoryManagement() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Category | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const { data: categories = [], isLoading } = useQuery<Category[]>({
    queryKey: ["knowledge-categories"],
    queryFn: () => api.get("/api/knowledge/categories").then(r => {
      const data = r.data;
      return Array.isArray(data) ? data : (data?.items ?? data?.categories ?? []);
    }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; slug: string; description?: string; parentId?: string | null }) =>
      api.post("/api/knowledge/categories", payload).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["knowledge-categories"] }); resetForm(); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...payload }: { id: string; name: string; description?: string }) =>
      api.patch(`/api/knowledge/categories/${id}`, payload).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["knowledge-categories"] }); resetForm(); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/knowledge/categories/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["knowledge-categories"] }),
  });

  function resetForm() {
    setShowForm(false);
    setEditTarget(null);
    setParentId(null);
    setName("");
    setDescription("");
  }

  function handleEdit(c: Category) {
    setEditTarget(c);
    setName(c.name);
    setDescription(c.description ?? "");
    setParentId(c.parentId);
    setShowForm(true);
  }

  function handleAddChild(pid: string) {
    setParentId(pid);
    setEditTarget(null);
    setName("");
    setDescription("");
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (editTarget) {
      updateMutation.mutate({ id: editTarget.id, name: name.trim(), description: description.trim() || undefined });
    } else {
      createMutation.mutate({
        name: name.trim(),
        slug: slugify(name.trim()),
        description: description.trim() || undefined,
        parentId,
      });
    }
  }

  const flat: Category[] = Array.isArray(categories) ? categories : [];
  const tree = buildTree(flat);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Category Management</h1>
          <p className="op-page-subtitle">Organise articles into a nested category tree (up to 3 levels).</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => { resetForm(); setShowForm(true); }}>
            + New Category
          </button>
        </div>
      </div>

      {showForm && (
        <div className="op-card op-card--pad-md" style={{ marginBottom: "var(--op-space-6)" }}>
          <h3 style={{ marginBottom: "var(--op-space-4)" }}>
            {editTarget ? "Edit Category" : parentId ? "New Sub-category" : "New Category"}
          </h3>
          <form onSubmit={handleSubmit} className="op-stack op-stack--md">
            <div className="op-form-field">
              <label className="op-form-field__label">Name <span className="op-form-field__req">*</span></label>
              <input className="op-input" value={name} onChange={e => setName(e.target.value)} required autoFocus />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Description</label>
              <input className="op-input" value={description} onChange={e => setDescription(e.target.value)} />
            </div>
            {!editTarget && (
              <div className="op-form-field">
                <label className="op-form-field__label">Parent Category</label>
                <select
                  className="op-select"
                  value={parentId ?? ""}
                  onChange={e => setParentId(e.target.value || null)}
                >
                  <option value="">None (top-level)</option>
                  {flat.filter(c => !c.parentId).map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="op-inline op-inline--gap-lg">
              <button
                className="op-btn op-btn--primary"
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {editTarget ? "Save Changes" : "Create"}
              </button>
              <button className="op-btn op-btn--ghost" type="button" onClick={resetForm}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {isLoading ? (
        <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />
      ) : tree.length === 0 ? (
        <div className="op-card op-card--pad-lg op-text-center op-text-muted">
          No categories yet. Create one to organise your knowledge base.
        </div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Articles</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tree.map(c => (
                <CategoryRow
                  key={c.id}
                  category={c}
                  depth={0}
                  onEdit={handleEdit}
                  onDelete={id => deleteMutation.mutate(id)}
                  onAddChild={handleAddChild}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}