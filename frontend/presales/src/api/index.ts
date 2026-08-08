/**
 * Presales API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchPresales = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/presales/engagements${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchPresale = (id: string) =>
  customFetch<unknown>(`/api/presales/engagements/${id}`);

export const createPresale = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/presales/engagements", { method: "POST", body: JSON.stringify(data) });

export const updatePresale = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/presales/engagements/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deletePresale = (id: string) =>
  customFetch<unknown>(`/api/presales/engagements/${id}`, { method: "DELETE" });

export const submitPresale = (id: string) =>
  customFetch<unknown>(`/api/presales/engagements/${id}/submit`, { method: "POST" });

export const approvePresale = (id: string) =>
  customFetch<unknown>(`/api/presales/engagements/${id}/approve`, { method: "POST" });

export const rejectPresale = (id: string, reason: string) =>
  customFetch<unknown>(`/api/presales/engagements/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });

export const fetchBOM = (presalesId: string) =>
  customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom`);

export const addBOMItem = (presalesId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom`, { method: "POST", body: JSON.stringify(data) });

export const updateBOMItem = (presalesId: string, itemId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom/${itemId}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteBOMItem = (presalesId: string, itemId: string) =>
  customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom/${itemId}`, { method: "DELETE" });
