import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { X } from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface EmailBlock {
  id: string;
  type: "heading" | "text" | "image" | "button" | "divider";
  content: string;
  styles?: Record<string, string>;
}

interface EmailSend {
  id?: string;
  subject: string;
  htmlBody: string;
  textBody?: string;
  status?: string;
  scheduledAt?: string;
}

// ── Block renderers ───────────────────────────────────────────────────────────

const BLOCK_DEFAULTS: Record<EmailBlock["type"], Partial<EmailBlock>> = {
  heading:  { content: "Your Heading Here" },
  text:     { content: "Add your message here." },
  image:    { content: "https://placehold.co/600x200" },
  button:   { content: "Click Here" },
  divider:  { content: "" },
};

function BlockPreview({ block, selected, onClick }: {
  block: EmailBlock;
  selected: boolean;
  onClick: () => void;
}) {
  const border = selected ? "2px solid var(--op-accent-dk)" : "2px solid transparent";
  return (
    <div
      onClick={onClick}
      style={{ border, borderRadius: 4, padding: "8px 12px", cursor: "pointer", marginBottom: 4, background: "#fff" }}
    >
      {block.type === "heading"  && <h2 style={{ margin: 0, fontSize: 22 }}>{block.content}</h2>}
      {block.type === "text"     && <p style={{ margin: 0 }}>{block.content}</p>}
      {block.type === "image"    && <img src={block.content} alt="email block" style={{ maxWidth: "100%", display: "block" }} />}
      {block.type === "button"   && (
        <div style={{ textAlign: "center" }}>
          <span style={{ background: "var(--op-accent)", color: "#fff", padding: "10px 24px", borderRadius: 4, display: "inline-block" }}>
            {block.content}
          </span>
        </div>
      )}
      {block.type === "divider"  && <hr style={{ border: "none", borderTop: "1px solid var(--op-gray-200)" }} />}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function blocksToHtml(blocks: EmailBlock[]): string {
  return `<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px">${
    blocks.map(b => {
      if (b.type === "heading")  return `<h2>${b.content}</h2>`;
      if (b.type === "text")     return `<p>${b.content}</p>`;
      if (b.type === "image")    return `<img src="${b.content}" style="max-width:100%" alt="" />`;
      if (b.type === "button")   return `<div style="text-align:center"><a href="#" style="background:var(--op-accent-dk);color:#fff;padding:10px 24px;border-radius:4px;text-decoration:none;display:inline-block">${b.content}</a></div>`;
      if (b.type === "divider")  return `<hr style="border:none;border-top:1px solid var(--op-gray-200)" />`;
      return "";
    }).join("\n")
  }</body></html>`;
}

function newBlock(type: EmailBlock["type"]): EmailBlock {
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, type, ...BLOCK_DEFAULTS[type] } as EmailBlock;
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function EmailBuilder() {
  const { t } = useTranslation();
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [blocks, setBlocks] = useState<EmailBlock[]>([
    newBlock("heading"),
    newBlock("text"),
    newBlock("button"),
  ]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [subject, setSubject] = useState("Your Campaign Subject");
  const [scheduledAt, setScheduledAt] = useState("");
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showMergeTagPicker, setShowMergeTagPicker] = useState(false);

  const selectedBlock = blocks.find(b => b.id === selectedId) ?? null;

  // Load existing template
  useQuery({
    queryKey: ["email-template", campaignId],
    queryFn: () => api.get(`/api/marketing/campaigns/${campaignId}/email-template`).then(r => r.data as EmailSend),
    enabled: !!campaignId,
    onSuccess: (data: EmailSend) => {
      if (data.subject) setSubject(data.subject);
    },
  } as Parameters<typeof useQuery>[0]);

  const saveTemplate = useMutation({
    mutationFn: (payload: { subject: string; htmlBody: string; textBody: string }) =>
      api.post(`/api/marketing/campaigns/${campaignId}/email-template`, payload).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["email-template", campaignId] }),
  });

  const scheduleEmail = useMutation({
    mutationFn: (payload: { sendId: string; scheduledAt: string }) =>
      api.post(`/api/marketing/campaigns/${campaignId}/schedule`, payload).then(r => r.data),
  });

  function handleSave() {
    const htmlBody = blocksToHtml(blocks);
    const textBody = blocks.map(b => b.content).join("\n");
    saveTemplate.mutate({ subject, htmlBody, textBody });
  }

  async function handleSchedule() {
    if (!scheduledAt) return;
    const saved = await saveTemplate.mutateAsync({
      subject,
      htmlBody: blocksToHtml(blocks),
      textBody: blocks.map(b => b.content).join("\n"),
    });
    if (saved?.id) {
      await scheduleEmail.mutateAsync({ sendId: saved.id, scheduledAt });
      navigate(`/marketing`);
    }
  }

  function updateBlock(id: string, patch: Partial<EmailBlock>) {
    setBlocks(bs => bs.map(b => b.id === id ? { ...b, ...patch } : b));
  }

  function removeBlock(id: string) {
    setBlocks(bs => bs.filter(b => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function moveBlock(from: number, to: number) {
    setBlocks(bs => {
      const next = [...bs];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("marketing.emailBuilder.title", "Email Builder")}</h1>
          <p className="op-page-subtitle">{t("marketing.emailBuilder.subtitle", "Design your campaign email")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>{t("actions.cancel", "Cancel")}</button>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={handleSave} disabled={saveTemplate.isPending}>
            {saveTemplate.isPending ? t("marketing.emailBuilder.saving", "Saving…") : t("marketing.emailBuilder.saveDraft", "Save Draft")}
          </button>
        </div>
      </div>

      {/* Subject line */}
      <div className="op-section-card" style={{ padding: "12px 16px", marginBottom: 16 }}>
        <label className="op-form-label" htmlFor="email-subject" style={{ marginBottom: 4 }}>
          {t("marketing.emailBuilder.subjectLine", "Subject Line")}
        </label>
        <input
          id="email-subject"
          className="op-input"
          value={subject}
          onChange={e => setSubject(e.target.value)}
          placeholder={t("marketing.emailBuilder.subjectPlaceholder", "Enter email subject…")}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 280px", gap: 16 }}>
        {/* Canvas */}
        <div>
          {/* Block palette */}
          <div className="op-section-card" style={{ padding: "10px 16px", marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["heading", "text", "image", "button", "divider"] as EmailBlock["type"][]).map(type => (
              <button
                key={type}
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => setBlocks(bs => [...bs, newBlock(type)])}
              >
                + {type.charAt(0).toUpperCase() + type.slice(1)}
              </button>
            ))}
          </div>

          {/* Email preview / drag canvas */}
          <div
            className="op-section-card"
            style={{ padding: 16, minHeight: 400, background: "var(--op-gray-50)" }}
            onDragOver={e => e.preventDefault()}
          >
            {blocks.map((block, idx) => (
              <div
                key={block.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragEnter={() => setDragOverIdx(idx)}
                onDragEnd={() => {
                  if (dragIdx !== null && dragOverIdx !== null && dragIdx !== dragOverIdx) {
                    moveBlock(dragIdx, dragOverIdx);
                  }
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                style={{
                  opacity: dragIdx === idx ? 0.4 : 1,
                  outline: dragOverIdx === idx && dragIdx !== idx ? "2px dashed var(--op-accent-dk)" : "none",
                  borderRadius: 4,
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 4 }}>
                  <span style={{ cursor: "grab", color: "#aaa", paddingTop: 10, fontSize: 16 }}>⠿</span>
                  <div style={{ flex: 1 }}>
                    <BlockPreview
                      block={block}
                      selected={selectedId === block.id}
                      onClick={() => setSelectedId(block.id)}
                    />
                  </div>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ color: "var(--op-danger)", padding: "4px 6px" }}
                    onClick={() => removeBlock(block.id)}
                    aria-label="Remove block"
                  ><X size={14} /></button>
                </div>
              </div>
            ))}
            {blocks.length === 0 && (
              <div style={{ textAlign: "center", color: "#aaa", padding: "60px 0" }}>
                {t("marketing.emailBuilder.emptyCanvas", "Add blocks from the palette above")}
              </div>
            )}
          </div>
        </div>

        {/* Properties panel */}
        <div>
          <div className="op-section-card" style={{ padding: 16 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>
              {selectedBlock
                ? t("marketing.emailBuilder.editBlock", "Edit {{type}}", { type: selectedBlock.type })
                : t("marketing.emailBuilder.selectBlock", "Select a block to edit")}
            </h3>
            {selectedBlock && selectedBlock.type !== "divider" && (
              <div className="op-form-group">
                <label className="op-form-label" htmlFor="block-content">
                  {t("marketing.emailBuilder.content", "Content")}
                </label>
                {selectedBlock.type === "text" ? (
                  <textarea
                    id="block-content"
                    className="op-input"
                    rows={5}
                    value={selectedBlock.content}
                    onChange={e => updateBlock(selectedBlock.id, { content: e.target.value })}
                  />
                ) : (
                  <input
                    id="block-content"
                    className="op-input"
                    value={selectedBlock.content}
                    onChange={e => updateBlock(selectedBlock.id, { content: e.target.value })}
                  />
                )}
                {/* Merge tag picker */}
                <div style={{ marginTop: 8, position: "relative" }}>
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => setShowMergeTagPicker(v => !v)}
                  >
                    {t("marketing.emailBuilder.insertMergeTag", "Insert Merge Tag")}
                  </button>
                  {showMergeTagPicker && (
                    <div style={{
                      position: "absolute", top: "100%", left: 0, zIndex: 100,
                      background: "var(--op-surface, #fff)",
                      border: "1px solid var(--op-border, var(--op-border))",
                      borderRadius: 6,
                      boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
                      padding: "4px 0",
                      minWidth: 180,
                    }}>
                      {["{{first_name}}", "{{last_name}}", "{{company}}", "{{email}}", "{{unsubscribe_link}}"].map(tag => (
                        <button
                          key={tag}
                          type="button"
                          style={{
                            display: "block", width: "100%", textAlign: "left",
                            padding: "6px 12px", border: "none", background: "transparent",
                            cursor: "pointer", fontSize: 13, fontFamily: "monospace",
                            color: "var(--op-accent, var(--op-accent))",
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt, var(--op-badge-blue-bg))")}
                          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                          onClick={() => {
                            const current = selectedBlock.content;
                            updateBlock(selectedBlock.id, { content: current + tag });
                            setShowMergeTagPicker(false);
                          }}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Schedule panel */}
          <div className="op-section-card" style={{ padding: 16, marginTop: 12 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>
              {t("marketing.emailBuilder.scheduleSend", "Schedule Send")}
            </h3>
            <div className="form-group">
              <label className="op-form-label" htmlFor="schedule-at">
                {t("marketing.emailBuilder.sendAt", "Send At")}
              </label>
              <input
                id="schedule-at"
                className="op-input"
                type="datetime-local"
                value={scheduledAt}
                onChange={e => setScheduledAt(e.target.value)}
              />
            </div>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              style={{ width: "100%" }}
              onClick={handleSchedule}
              disabled={!scheduledAt || scheduleEmail.isPending}
            >
              {scheduleEmail.isPending
                ? t("marketing.emailBuilder.scheduling", "Scheduling…")
                : t("marketing.emailBuilder.scheduleSend", "Schedule Send")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}