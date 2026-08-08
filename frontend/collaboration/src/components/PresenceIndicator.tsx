/**
 * PresenceIndicator — shows avatars of users currently viewing a record.
 *
 * Subscribes to the SSE stream for `presence:{entityType}:{entityId}` events.
 * Sends join/heartbeat/leave signals to the collab-service.
 *
 * Usage:
 *   <PresenceIndicator entityType="lead" entityId="uuid" />
 */

import React, { useEffect, useRef, useState } from "react";
import api from "@shared/lib/apiClient";

interface PresenceUser {
  userId: string;
  userName: string;
  userColor: string;
  userAvatar?: string;
  joinedAt: string;
  lastSeenAt: string;
}

interface PresenceIndicatorProps {
  entityType: string;
  entityId: string;
  /** Current user info for join/heartbeat */
  currentUserId?: string;
  currentUserName?: string;
  currentUserColor?: string;
  currentUserAvatar?: string;
  /** Max avatars to show before "+N" overflow */
  maxVisible?: number;
}

const HEARTBEAT_INTERVAL_MS = 30_000; // 30 s
const SSE_BASE = "/api/collab/stream";

export function PresenceIndicator({
  entityType,
  entityId,
  currentUserId,
  currentUserName,
  currentUserColor = "var(--op-chart-1)",
  currentUserAvatar,
  maxVisible = 5,
}: PresenceIndicatorProps) {
  const [users, setUsers] = useState<PresenceUser[]>([]);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const esRef = useRef<EventSource | null>(null);

  // ── Join on mount, leave on unmount ──────────────────────────────────────
  useEffect(() => {
    if (!currentUserId || !currentUserName) return;

    const join = () =>
      api
        .post(`/api/collab/presence/${entityType}/${entityId}/join`, {
          userName: currentUserName,
          userColor: currentUserColor,
          userAvatar: currentUserAvatar,
        })
        .then(r => setUsers((r.data as { users: PresenceUser[] }).users))
        .catch(() => {});

    const heartbeat = () =>
      api
        .post(`/api/collab/presence/${entityType}/${entityId}/heartbeat`, {
          userName: currentUserName,
          userColor: currentUserColor,
          userAvatar: currentUserAvatar,
        })
        .then(r => setUsers((r.data as { users: PresenceUser[] }).users))
        .catch(() => {});

    const leave = () =>
      api
        .post(`/api/collab/presence/${entityType}/${entityId}/leave`)
        .catch(() => {});

    join();
    heartbeatRef.current = setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      leave();
    };
  }, [entityType, entityId, currentUserId, currentUserName, currentUserColor, currentUserAvatar]);

  // ── SSE subscription for real-time presence updates ──────────────────────
  useEffect(() => {
    const tenantId = (window as unknown as Record<string, string>)["__TENANT_ID__"] ?? "";
    const userId = currentUserId ?? "";
    const url = `${SSE_BASE}?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}&tenantId=${encodeURIComponent(tenantId)}&userId=${encodeURIComponent(userId)}`;

    const es = new EventSource(url);
    esRef.current = es;

    es.addEventListener("presence", (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data) as { users: PresenceUser[] };
        if (payload.users) setUsers(payload.users);
      } catch {
        // ignore parse errors
      }
    });

    es.onerror = () => {
      // SSE will auto-reconnect; no action needed
    };

    return () => {
      es.close();
      esRef.current = null;
    };
  }, [entityType, entityId, currentUserId]);

  // ── Render ────────────────────────────────────────────────────────────────
  const visible = users.slice(0, maxVisible);
  const overflow = users.length - maxVisible;

  if (users.length === 0) return null;

  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}
      title={users.map(u => u.userName).join(", ") + " viewing"}
      aria-label={`${users.length} user${users.length !== 1 ? "s" : ""} viewing`}
    >
      <div style={{ display: "flex", alignItems: "center" }}>
        {visible.map((user, i) => (
          <UserAvatar
            key={user.userId}
            user={user}
            style={{ marginLeft: i > 0 ? -8 : 0, zIndex: maxVisible - i }}
          />
        ))}
        {overflow > 0 && (
          <div
            style={{
              width: 28, height: 28, borderRadius: "50%",
              background: "var(--op-gray-200)", border: "2px solid #fff",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "0.6875rem", fontWeight: 700, color: "var(--op-muted)",
              marginLeft: -8, zIndex: 0,
            }}
          >
            +{overflow}
          </div>
        )}
      </div>
      <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginLeft: "0.25rem" }}>
        {users.length === 1 ? "1 viewing" : `${users.length} viewing`}
      </span>
    </div>
  );
}

function UserAvatar({ user, style }: { user: PresenceUser; style?: React.CSSProperties }) {
  return (
    <div
      title={user.userName}
      style={{
        width: 28, height: 28, borderRadius: "50%",
        border: "2px solid #fff",
        background: user.userColor,
        overflow: "hidden",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
        ...style,
      }}
    >
      {user.userAvatar ? (
        <img
          src={user.userAvatar}
          alt={user.userName}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <span style={{ fontSize: "0.6875rem", fontWeight: 700, color: "#fff" }}>
          {user.userName.charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  );
}

export default PresenceIndicator;
