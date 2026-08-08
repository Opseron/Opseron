/**
 * Notifications API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchNotifications = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/notifications${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchUnreadCount = () =>
  customFetch<unknown>("/api/notifications/count");

export const markRead = (id: string) =>
  customFetch<unknown>(`/api/notifications/${id}`, { method: "PATCH", body: JSON.stringify({ read: true }) });

export const markAllRead = () =>
  customFetch<unknown>("/api/notifications/read-all", { method: "PATCH" });

export const deleteNotifications = () =>
  customFetch<unknown>("/api/notifications", { method: "DELETE" });

export const fetchSettings = () =>
  customFetch<unknown>("/api/notifications/settings");

export const updateSettings = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/notifications/settings", { method: "PATCH", body: JSON.stringify(data) });
