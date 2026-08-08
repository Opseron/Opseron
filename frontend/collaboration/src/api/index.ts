/**
 * Collaboration API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchComments = (entityType: string, entityId: string) =>
  customFetch<unknown>(`/api/collaboration/comments?entityType=${entityType}&entityId=${entityId}`);

export const addComment = (data: { entityType: string; entityId: string; content: string; parentId?: string }) =>
  customFetch<unknown>("/api/collaboration/comments", { method: "POST", body: JSON.stringify(data) });

export const updateComment = (id: string, content: string) =>
  customFetch<unknown>(`/api/collaboration/comments/${id}`, { method: "PATCH", body: JSON.stringify({ content }) });

export const deleteComment = (id: string) =>
  customFetch<unknown>(`/api/collaboration/comments/${id}`, { method: "DELETE" });

export const fetchActivity = (params?: Record<string, string>) =>
  (!params || (params["resourceType"] && params["resourceId"]))
    ? customFetch<unknown>(`/api/collaboration/activity${params ? `?${new URLSearchParams(params)}` : ""}`)
    : customFetch<unknown>(`/api/collaboration/activity/global?${new URLSearchParams(params)}`);

export const fetchGlobalActivity = (limit = 50) =>
  customFetch<unknown>(`/api/collaboration/activity/global?limit=${limit}`);

export const fetchMentions = (read?: boolean) =>
  customFetch<unknown>(`/api/collaboration/mentions${read !== undefined ? `?read=${read}` : ""}`);

export const markMentionRead = (id: string) =>
  customFetch<unknown>(`/api/collaboration/mentions/${id}`, { method: "PATCH", body: JSON.stringify({ read: true }) });
