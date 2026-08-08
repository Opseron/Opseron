import React, { useEffect, useState } from "react";
import { getToken } from "../../lib/apiClient";

export interface PresenceUser {
  userId: string;
  userName: string;
  userColor: string;
  joinedAt: string;
  lastSeen: string;
}

interface PresenceAvatarsProps {
  entityType: string;
  entityId: string;
  maxVisible?: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function PresenceAvatars({ entityType, entityId, maxVisible = 5 }: PresenceAvatarsProps) {
  const [users, setUsers] = useState<PresenceUser[]>([]);

  // Fetch initial presence state
  useEffect(() => {
    if (!entityType || !entityId) return;
    const token = getToken();
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    fetch(`/api/collaboration/presence/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`, { headers })
      .then((r) => r.json())
      .then((data: { users: PresenceUser[] }) => setUsers(data.users ?? []))
      .catch(() => {});
  }, [entityType, entityId]);

  // Subscribe to SSE for real-time presence updates
  useEffect(() => {
    if (!entityType || !entityId) return;

    const token = getToken();
    const tokenParam = token ? `&token=${encodeURIComponent(token)}` : "";
    const url = `/api/collaboration/stream?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}${tokenParam}`;
    const es = new EventSource(url);

    es.addEventListener("presence", (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data) as { users: PresenceUser[] };
        setUsers(data.users ?? []);
      } catch {
        // ignore malformed events
      }
    });

    return () => {
      es.close();
    };
  }, [entityType, entityId]);

  if (users.length === 0) return null;

  const visible = users.slice(0, maxVisible);
  const overflow = users.length - maxVisible;

  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 0 }}
      title={users.map((u) => u.userName).join(", ")}
      aria-label={`${users.length} active user${users.length !== 1 ? "s" : ""}: ${users.map((u) => u.userName).join(", ")}`}
    >
      {visible.map((user, i) => (
        <div
          key={user.userId}
          title={user.userName}
          style={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            backgroundColor: user.userColor,
            border: "2px solid white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            fontWeight: 600,
            color: "#fff",
            marginLeft: i === 0 ? 0 : -8,
            zIndex: maxVisible - i,
            position: "relative",
            cursor: "default",
            userSelect: "none" }}
        >
          {getInitials(user.userName)}
        </div>
      ))}
      {overflow > 0 && (
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            backgroundColor: "var(--op-muted)",
            border: "2px solid white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            fontWeight: 600,
            color: "#fff",
            marginLeft: -8,
            position: "relative",
            cursor: "default",
            userSelect: "none" }}
          title={`${overflow} more user${overflow !== 1 ? "s" : ""}`}
        >
          +{overflow}
        </div>
      )}
    </div>
  );
}

export default PresenceAvatars;
