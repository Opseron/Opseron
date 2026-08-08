/**
 * MentionInput — textarea with @mention support.
 *
 * When the user types "@", a user picker dropdown appears.
 * On selection, the mention is inserted into the text and
 * POST /api/collab/mentions is called to notify the mentioned user.
 *
 * Usage:
 *   <MentionInput
 *     value={text}
 *     onChange={setText}
 *     entityType="lead"
 *     entityId="uuid"
 *     users={[{ id, name, avatarUrl? }]}
 *   />
 */

import React, { useRef, useState, useCallback } from "react";
import api from "@shared/lib/apiClient";

export interface MentionUser {
  id: string;
  name: string;
  avatarUrl?: string;
}

interface MentionInputProps {
  value: string;
  onChange: (value: string) => void;
  entityType: string;
  entityId: string;
  /** List of users available for @mention */
  users?: MentionUser[];
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
}

export function MentionInput({
  value,
  onChange,
  entityType,
  entityId,
  users = [],
  placeholder = "Add a comment… Use @ to mention someone",
  rows = 3,
  disabled,
}: MentionInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [remoteUsers, setRemoteUsers] = useState<MentionUser[]>([]);

  React.useEffect(() => {
    if (!showPicker || pickerQuery.trim().length < 1) {
      setRemoteUsers([]);
      return;
    }
    const id = window.setTimeout(() => {
      void api.get("/api/users/search", { params: { q: pickerQuery, limit: 10 } })
        .then((response) => {
          const rows = Array.isArray(response.data) ? response.data : [];
          setRemoteUsers(rows.map((row: { id: string; firstName?: string; lastName?: string; email?: string; avatarUrl?: string | null }) => ({
            id: row.id,
            name: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.email || row.id,
            avatarUrl: row.avatarUrl ?? undefined,
          })));
        })
        .catch(() => setRemoteUsers([]));
    }, 300);
    return () => window.clearTimeout(id);
  }, [pickerQuery, showPicker]);

  const filteredUsers = (remoteUsers.length > 0 ? remoteUsers : users).filter(u =>
    pickerQuery === "" || u.name.toLowerCase().includes(pickerQuery.toLowerCase()),
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const text = e.target.value;
      onChange(text);

      // Detect @ trigger
      const cursor = e.target.selectionStart ?? text.length;
      const textBefore = text.slice(0, cursor);
      const atMatch = textBefore.match(/@(\w*)$/);

      if (atMatch) {
        setMentionStart(cursor - atMatch[0].length);
        setPickerQuery(atMatch[1] ?? "");
        setShowPicker(true);
      } else {
        setShowPicker(false);
        setMentionStart(null);
      }
    },
    [onChange],
  );

  const selectUser = useCallback(
    async (user: MentionUser) => {
      if (mentionStart === null) return;

      const before = value.slice(0, mentionStart);
      const after = value.slice(textareaRef.current?.selectionStart ?? value.length);
      const username = user.name.toLowerCase().replace(/\s+/g, ".");
      const newValue = `${before}@${username} ${after}`;
      onChange(newValue);
      setShowPicker(false);
      setMentionStart(null);

      // Notify the mentioned user
      try {
        await api.post("/api/collab/mentions", {
          mentionedUserId: user.id,
          entityType,
          entityId,
        });
      } catch {
        // non-fatal — mention notification failure shouldn't block the user
      }

      // Restore focus
      setTimeout(() => textareaRef.current?.focus(), 0);
    },
    [value, mentionStart, onChange, entityType, entityId],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape" && showPicker) {
      setShowPicker(false);
      e.preventDefault();
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        style={{
          width: "100%", boxSizing: "border-box",
          padding: "0.5rem 0.75rem",
          border: "1px solid var(--op-gray-200)", borderRadius: 6,
          fontSize: "0.875rem", fontFamily: "inherit",
          resize: "vertical", outline: "none",
          opacity: disabled ? 0.6 : 1,
        }}
        onFocus={e => (e.currentTarget.style.borderColor = "var(--op-chart-1)")}
        onBlur={e => (e.currentTarget.style.borderColor = "var(--op-gray-200)")}
      />

      {/* User picker dropdown */}
      {showPicker && filteredUsers.length > 0 && (
        <div
          style={{
            position: "absolute",
            bottom: "calc(100% + 4px)",
            left: 0,
            background: "#fff",
            border: "1px solid var(--op-gray-200)",
            borderRadius: 8,
            boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
            zIndex: 1000,
            minWidth: 220,
            maxHeight: 200,
            overflowY: "auto",
          }}
        >
          <div style={{
            padding: "0.375rem 0.75rem",
            fontSize: "0.6875rem", fontWeight: 700,
            color: "var(--op-gray-400)", textTransform: "uppercase", letterSpacing: "0.06em",
            borderBottom: "1px solid var(--op-gray-100)",
          }}>
            Mention a person
          </div>
          {filteredUsers.map(user => (
            <button
              key={user.id}
              type="button"
              onMouseDown={e => { e.preventDefault(); selectUser(user); }}
              style={{
                display: "flex", alignItems: "center", gap: "0.625rem",
                width: "100%", padding: "0.5rem 0.75rem",
                background: "none", border: "none",
                cursor: "pointer", textAlign: "left",
                fontFamily: "inherit",
              }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--op-gray-50)")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }}
                />
              ) : (
                <div style={{
                  width: 24, height: 24, borderRadius: "50%",
                  background: "var(--op-chart-1)", color: "#fff",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "0.6875rem", fontWeight: 700, flexShrink: 0,
                }}>
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
              <span style={{ fontSize: "0.875rem", color: "var(--op-brand-lt)" }}>{user.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default MentionInput;
