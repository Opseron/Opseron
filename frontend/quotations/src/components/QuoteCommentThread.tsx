import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

interface Comment {
  id: string;
  userId: string;
  userName?: string;
  text: string;
  createdAt: string;
}

interface QuoteCommentThreadProps {
  quoteId: string;
}

function fetchComments(quoteId: string): Promise<Comment[]> {
  return api.get(`/api/quotations/${quoteId}/comments`).then(r => r.data);
}

function postComment(quoteId: string, text: string): Promise<Comment> {
  return api.post(`/api/quotations/${quoteId}/comments`, { text }).then(r => r.data);
}

function deleteComment(quoteId: string, commentId: string): Promise<void> {
  return api.delete(`/api/quotations/${quoteId}/comments/${commentId}`).then(r => r.data);
}

export default function QuoteCommentThread({ quoteId }: QuoteCommentThreadProps) {
  const { t: _t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  const { data: comments = [], isLoading } = useQuery<Comment[]>({
    queryKey: ["quote-comments", quoteId],
    queryFn: () => fetchComments(quoteId),
    enabled: open,
  });

  const addComment = useMutation({
    mutationFn: (t: string) => postComment(quoteId, t),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quote-comments", quoteId] });
      setText("");
      toast.success("Comment added");
    },
    onError: () => toast.error("Failed to add comment"),
  });

  const removeComment = useMutation({
    mutationFn: (commentId: string) => deleteComment(quoteId, commentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quote-comments", quoteId] });
      toast.success("Comment deleted");
    },
    onError: () => toast.error("Failed to delete comment"),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    addComment.mutate(text.trim());
  }

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--space-6)" }}>
      <div
        className="card-header"
        style={{ cursor: "pointer", userSelect: "none" }}
        onClick={() => setOpen(o => !o)}
      >
        <span className="card-title">
          Internal comments
          {comments.length > 0 && (
            <span className="op-badge op-badge--blue" style={{ marginLeft: "0.5rem", fontSize: "0.7rem" }}>
              {comments.length}
            </span>
          )}
        </span>
        <span style={{ marginLeft: "auto", color: "var(--op-muted)", fontSize: "0.8rem" }}>
          {open ? "▲ Collapse" : "▼ Expand"}
        </span>
      </div>

      {open && (
        <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
          {isLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {[1, 2].map(i => (
                <div key={i} className="op-skeleton" style={{ height: "3rem", borderRadius: "var(--radius)" }} />
              ))}
            </div>
          ) : comments.length === 0 ? (
            <p className="text-muted text-sm" style={{ textAlign: "center", padding: "var(--space-4) 0" }}>
              No comments yet. Add one below.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              {comments.map(c => (
                <div
                  key={c.id}
                  style={{
                    background: "var(--op-bg)",
                    borderRadius: "var(--radius)",
                    padding: "0.625rem 0.875rem",
                    display: "flex",
                    gap: "0.75rem",
                    alignItems: "flex-start",
                  }}
                >
                  <div
                    style={{
                      width: "2rem", height: "2rem", borderRadius: "50%",
                      background: "var(--op-accent)", color: "#fff",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "0.75rem", fontWeight: 700, flexShrink: 0,
                    }}
                  >
                    {(c.userName ?? "U").charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
                      <span style={{ fontWeight: 600, fontSize: "0.8rem" }}>{c.userName ?? "Team member"}</span>
                      <span className="text-muted" style={{ fontSize: "0.7rem" }}>
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.875rem", wordBreak: "break-word" }}>{c.text}</p>
                  </div>
                  {(user?.id === c.userId || user?.role === "admin") && (
                    <button
                      className="op-btn op-btn--ghost"
                      style={{ padding: "0.25rem", fontSize: "0.75rem", color: "var(--op-danger)", flexShrink: 0 }}
                      onClick={() => removeComment.mutate(c.id)}
                      disabled={removeComment.isPending}
                      title="Delete comment"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <input
              className="op-input"
              style={{ flex: 1 }}
              placeholder="Add an internal comment…"
              value={text}
              onChange={e => setText(e.target.value)}
              disabled={addComment.isPending}
            />
            <button
              type="submit"
              className="op-btn op-btn--primary"
              disabled={addComment.isPending || !text.trim()}
            >
              {addComment.isPending ? "…" : "Post"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

