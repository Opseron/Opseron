/**
 * CommentThread — embeddable comment thread for any record.
 *
 * Usage:
 *   <CommentThread entityType="lead" entityId="uuid-here" />
 *
 * Fetches/posts via GET/POST /api/collab/threads/:entityType/:entityId
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface ThreadComment {
  id: string;
  authorId: string;
  content: string;
  parentCommentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ThreadResponse {
  thread: { id: string; entityType: string; entityId: string };
  comments: ThreadComment[];
}

interface CommentThreadProps {
  entityType: string;
  entityId: string;
  /** Optional: display name of the current user (for optimistic UI) */
  currentUserName?: string;
}

function fetchThread(entityType: string, entityId: string): Promise<ThreadResponse> {
  return api.get(`/api/collab/threads/${entityType}/${entityId}`).then(r => r.data);
}

function postComment(entityType: string, entityId: string, content: string, parentCommentId?: string) {
  return api
    .post(`/api/collab/threads/${entityType}/${entityId}/comments`, { content, parentCommentId })
    .then(r => r.data);
}

export function CommentThread({ entityType, entityId, currentUserName }: CommentThreadProps) {
  const qc = useQueryClient();
  const queryKey = ["collab-thread", entityType, entityId];

  const { data, isLoading, error } = useQuery<ThreadResponse>({
    queryKey,
    queryFn: () => fetchThread(entityType, entityId),
    staleTime: 30_000,
  });

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: ({ content, parentCommentId }: { content: string; parentCommentId?: string }) =>
      postComment(entityType, entityId, content, parentCommentId),
    onSuccess: () => {
      setDraft("");
      setReplyTo(null);
      qc.invalidateQueries({ queryKey });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    mutation.mutate({ content: draft.trim(), parentCommentId: replyTo ?? undefined });
  };

  if (isLoading) {
    return (
      <div style={{ padding: "1rem" }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{ height: 48, background: "var(--op-gray-50)", borderRadius: 6, marginBottom: 8, animation: "pulse 1.5s infinite" }} />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "1rem", color: "var(--op-danger)", fontSize: "0.875rem" }}>
        Failed to load comments.
      </div>
    );
  }

  const comments = data?.comments ?? [];
  const topLevel = comments.filter(c => !c.parentCommentId);
  const replies = (parentId: string) => comments.filter(c => c.parentCommentId === parentId);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      {/* Comment list */}
      {topLevel.length === 0 && (
        <p style={{ fontSize: "0.8125rem", color: "var(--op-gray-400)", textAlign: "center", padding: "1rem 0" }}>
          No comments yet. Be the first to comment.
        </p>
      )}

      {topLevel.map(comment => (
        <div key={comment.id}>
          <CommentBubble
            comment={comment}
            onReply={() => setReplyTo(replyTo === comment.id ? null : comment.id)}
            isReplying={replyTo === comment.id}
          />
          {/* Replies */}
          {replies(comment.id).map(reply => (
            <div key={reply.id} style={{ marginLeft: "2rem", marginTop: "0.5rem" }}>
              <CommentBubble comment={reply} />
            </div>
          ))}
          {/* Inline reply box */}
          {replyTo === comment.id && (
            <div style={{ marginLeft: "2rem", marginTop: "0.5rem" }}>
              <CommentInput
                value={draft}
                onChange={setDraft}
                onSubmit={handleSubmit}
                placeholder={`Reply to comment…`}
                isSubmitting={mutation.isPending}
                onCancel={() => { setReplyTo(null); setDraft(""); }}
              />
            </div>
          )}
        </div>
      ))}

      {/* New top-level comment */}
      {!replyTo && (
        <CommentInput
          value={draft}
          onChange={setDraft}
          onSubmit={handleSubmit}
          placeholder={currentUserName ? `Comment as ${currentUserName}…` : "Add a comment…"}
          isSubmitting={mutation.isPending}
        />
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────

function CommentBubble({
  comment,
  onReply,
  isReplying,
}: {
  comment: ThreadComment;
  onReply?: () => void;
  isReplying?: boolean;
}) {
  const date = new Date(comment.createdAt).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div style={{
      background: "var(--op-gray-50)",
      border: "1px solid var(--op-gray-200)",
      borderRadius: 8,
      padding: "0.625rem 0.875rem",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
        <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-600)" }}>
          {comment.authorId.slice(0, 8)}…
        </span>
        <span style={{ fontSize: "0.6875rem", color: "var(--op-gray-400)" }}>{date}</span>
      </div>
      <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--op-brand-lt)", whiteSpace: "pre-wrap" }}>
        {comment.content}
      </p>
      {onReply && (
        <button
          type="button"
          onClick={onReply}
          style={{
            marginTop: "0.375rem",
            background: "none", border: "none", cursor: "pointer",
            fontSize: "0.75rem", color: isReplying ? "var(--op-chart-1)" : "var(--op-muted)",
            padding: 0, fontFamily: "inherit",
          }}
        >
          {isReplying ? "Cancel reply" : "Reply"}
        </button>
      )}
    </div>
  );
}

function CommentInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  isSubmitting,
  onCancel,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  placeholder?: string;
  isSubmitting?: boolean;
  onCancel?: () => void;
}) {
  return (
    <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder ?? "Add a comment…"}
        rows={3}
        style={{
          width: "100%", boxSizing: "border-box",
          padding: "0.5rem 0.75rem",
          border: "1px solid var(--op-gray-200)", borderRadius: 6,
          fontSize: "0.875rem", fontFamily: "inherit",
          resize: "vertical", outline: "none",
        }}
        onFocus={e => (e.currentTarget.style.borderColor = "var(--op-chart-1)")}
        onBlur={e => (e.currentTarget.style.borderColor = "var(--op-gray-200)")}
      />
      <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: "0.375rem 0.875rem",
              background: "none", border: "1px solid var(--op-gray-200)",
              borderRadius: 6, cursor: "pointer",
              fontSize: "0.8125rem", color: "var(--op-muted)", fontFamily: "inherit",
            }}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!value.trim() || isSubmitting}
          style={{
            padding: "0.375rem 0.875rem",
            background: "var(--op-chart-1)", border: "none",
            borderRadius: 6, cursor: "pointer",
            fontSize: "0.8125rem", color: "#fff", fontFamily: "inherit",
            opacity: !value.trim() || isSubmitting ? 0.5 : 1,
          }}
        >
          {isSubmitting ? "Posting…" : "Post"}
        </button>
      </div>
    </form>
  );
}

export default CommentThread;
