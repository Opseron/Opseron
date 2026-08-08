/**
 * Service API functions — use customFetch from @workspace/api-client-react.
 * Replaces the local axios instance with the shared customFetch which handles
 * auth headers, tenant context, and error normalisation automatically.
 */
import { customFetch } from "@workspace/api-client-react";

export const serviceOrdersApi = {
  list:   (params?: Record<string, string>) =>
    customFetch<unknown>(`/api/service/orders${params ? `?${new URLSearchParams(params)}` : ""}`),
  get:    (id: string) =>
    customFetch<unknown>(`/api/service/orders/${id}`),
  create: (data: unknown) =>
    customFetch<unknown>("/api/service/orders", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: unknown) =>
    customFetch<unknown>(`/api/service/orders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  delete: (id: string) =>
    customFetch<unknown>(`/api/service/orders/${id}`, { method: "DELETE" }),
};

export const equipmentApi = {
  list:           (params?: Record<string, string>) =>
    customFetch<unknown>(`/api/service/equipment${params ? `?${new URLSearchParams(params)}` : ""}`),
  get:            (id: string) =>
    customFetch<unknown>(`/api/service/equipment/${id}`),
  serviceHistory: (id: string) =>
    customFetch<unknown>(`/api/service/equipment/${id}/service-history`),
  create:         (data: unknown) =>
    customFetch<unknown>("/api/service/equipment", { method: "POST", body: JSON.stringify(data) }),
  update:         (id: string, data: unknown) =>
    customFetch<unknown>(`/api/service/equipment/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  delete:         (id: string) =>
    customFetch<unknown>(`/api/service/equipment/${id}`, { method: "DELETE" }),
};

// ─── Saved Views ──────────────────────────────────────────────────────────

export const fetchSavedViews = (entityType?: string) =>
  customFetch<unknown>(`/api/service/saved-views${entityType ? `?entityType=${entityType}` : ""}`);

export const createSavedView = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/service/saved-views", { method: "POST", body: JSON.stringify(data) });

export const updateSavedView = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/service/saved-views/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteSavedView = (id: string) =>
  customFetch<unknown>(`/api/service/saved-views/${id}`, { method: "DELETE" });

// ─── Favorites ─────────────────────────────────────────────────────────────────

export const fetchFavorites = (entityType?: string) =>
  customFetch<unknown>(`/api/service/favorites${entityType ? `?entityType=${entityType}` : ""}`);

export const addFavorite = (entityType: string, entityId: string) =>
  customFetch<unknown>("/api/service/favorites", { method: "POST", body: JSON.stringify({ entityType, entityId }) });

export const removeFavorite = (id: string) =>
  customFetch<unknown>(`/api/service/favorites/${id}`, { method: "DELETE" });

export const maintenanceApi = {
  list:   (params?: Record<string, string>) =>
    customFetch<unknown>(`/api/service/maintenance-schedules${params ? `?${new URLSearchParams(params)}` : ""}`),
  get:    (id: string) =>
    customFetch<unknown>(`/api/service/maintenance-schedules/${id}`),
  create: (data: unknown) =>
    customFetch<unknown>("/api/service/maintenance-schedules", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: unknown) =>
    customFetch<unknown>(`/api/service/maintenance-schedules/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  delete: (id: string) =>
    customFetch<unknown>(`/api/service/maintenance-schedules/${id}`, { method: "DELETE" }),
};
