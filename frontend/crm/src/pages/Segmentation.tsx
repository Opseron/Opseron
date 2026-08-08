import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  useListCrmAccounts,
  getListCrmAccountsQueryKey,
  useUpdateCrmAccount,
} from "@workspace/api-client-react";
import type { CrmAccount } from "@workspace/api-client-react";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import {
  useCreateCrmSegment,
  useUpdateCrmSegment,
  useDeleteCrmSegment,
} from "../hooks";

interface Segment {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
}

export default function Segmentation() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: accounts, isLoading } = useListCrmAccounts();
  const updateAccount = useUpdateCrmAccount({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmAccountsQueryKey() }),
  });
  const createSegment = useCreateCrmSegment();
  const updateSegment = useUpdateCrmSegment();
  const deleteSegment = useDeleteCrmSegment();

  const { data: segmentsData } = useQuery({
    queryKey: ["crm-segments"],
    queryFn: () => customFetch<Segment[]>("/api/crm/segments"),
  });
  const segments = Array.isArray(segmentsData) ? segmentsData : [];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [segmentInput, setSegmentInput] = useState("");
  const [newSegmentName, setNewSegmentName] = useState("");
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editingSegmentName, setEditingSegmentName] = useState("");

  function handleAddSegment(account: CrmAccount) {
    const existing = Array.isArray(account.segments) ? account.segments : [];
    const newSeg = segmentInput.trim();
    if (!newSeg || existing.includes(newSeg)) return;
    updateAccount.mutate(
      { id: account.id, data: { companyName: account.companyName, segments: [...existing, newSeg] } },
      { onSuccess: () => { setEditingId(null); setSegmentInput(""); } },
    );
  }

  function handleCreateSegment() {
    const name = newSegmentName.trim();
    if (!name) return;
    createSegment.mutate({ name }, {
      onSuccess: () => setNewSegmentName(""),
    });
  }

  function handleSaveSegment(id: string) {
    const name = editingSegmentName.trim();
    if (!name) return;
    updateSegment.mutate({ id, name }, {
      onSuccess: () => { setEditingSegmentId(null); setEditingSegmentName(""); },
    });
  }

  function handleDeleteSegment(id: string) {
    if (!confirm(t("crm.confirmDeleteSegment", "Delete this segment?"))) return;
    deleteSegment.mutate(id);
  }

  const columns: Column<CrmAccount>[] = [
    { key: "companyName", header: "Company" },
    { key: "industry",    header: "Industry",  width: "140px" },
    {
      key: "segments",
      header: "Segments",
      render: (v) => {
        const segs = v as string[] | undefined;
        if (!segs?.length) return <span className="text-muted">No segments</span>;
        return (
          <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
            {segs.map((s) => <span key={s} className="op-badge">{s}</span>)}
          </div>
        );
      },
    },
    {
      key: "id",
      header: "Add Segment",
      width: "220px",
      render: (_, row) =>
        editingId === row.id ? (
          <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
            <input
              className="op-input"
              style={{ width: "120px" }}
              value={segmentInput}
              onChange={e => setSegmentInput(e.target.value)}
              placeholder="Segment label"
              autoFocus
            />
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => handleAddSegment(row)}>Add</button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditingId(null)}>{t("actions.close", "Close")}</button>
          </div>
        ) : (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditingId(row.id); setSegmentInput(""); }}>
            + Segment
          </button>
        ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.segmentation")}</h1>
          <p className="op-page-subtitle">Tag accounts with segment labels for targeted campaigns and reporting</p>
        </div>
      </div>

      <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)", padding: "var(--op-space-4)" }}>
        <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-3)" }}>
          <span className="op-section-card__title">Segment Library</span>
        </div>
        <div style={{ display: "flex", gap: "var(--op-space-2)", marginBottom: "var(--op-space-3)" }}>
          <input
            className="op-input"
            style={{ maxWidth: 240 }}
            value={newSegmentName}
            onChange={e => setNewSegmentName(e.target.value)}
            placeholder="New segment name"
          />
          <button className="op-btn op-btn--primary op-btn--sm" onClick={handleCreateSegment} disabled={!newSegmentName.trim()}>
            + Create
          </button>
        </div>
        {segments.length === 0 ? (
          <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No segments yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
            {segments.map((seg) => (
              <div key={seg.id} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                {editingSegmentId === seg.id ? (
                  <>
                    <input
                      className="op-input"
                      style={{ width: 200 }}
                      value={editingSegmentName}
                      onChange={e => setEditingSegmentName(e.target.value)}
                      autoFocus
                    />
                    <button className="op-btn op-btn--primary op-btn--sm" onClick={() => handleSaveSegment(seg.id)} disabled={!editingSegmentName.trim()}>Save</button>
                    <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditingSegmentId(null)}>{t("actions.close", "Close")}</button>
                  </>
                ) : (
                  <>
                    <span className="op-badge" style={seg.color ? { background: `${seg.color}22`, color: seg.color } : undefined}>{seg.name}</span>
                    {seg.description && <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{seg.description}</span>}
                    <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditingSegmentId(seg.id); setEditingSegmentName(seg.name); }}>
                      {t("common.edit", "Edit")}
                    </button>
                    <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => handleDeleteSegment(seg.id)}>
                      {t("common.delete", "Delete")}
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <DataTable<CrmAccount>
        columns={columns}
        data={Array.isArray(accounts) ? accounts as CrmAccount[] : []}
        loading={isLoading}
        emptyMessage="No accounts to segment."
      />
    </div>
  );
}
