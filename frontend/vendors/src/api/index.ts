/**
 * Vendors API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchVendors = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/vendors${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchVendor = (id: string) =>
  customFetch<unknown>(`/api/vendors/${id}`);

export const createVendor = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/vendors", { method: "POST", body: JSON.stringify(data) });

export const updateVendor = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/vendors/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteVendor = (id: string) =>
  customFetch<unknown>(`/api/vendors/${id}`, { method: "DELETE" });

export const fetchVendorProducts = (vendorId: string) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/products`);

export const addVendorProduct = (vendorId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/products`, { method: "POST", body: JSON.stringify(data) });

export const updateVendorProduct = (vendorId: string, productId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/products/${productId}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteVendorProduct = (vendorId: string, productId: string) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/products/${productId}`, { method: "DELETE" });

export const fetchVendorContacts = (vendorId: string) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/contacts`);

export const addVendorContact = (vendorId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/vendors/${vendorId}/contacts`, { method: "POST", body: JSON.stringify(data) });

export const searchProducts = (q: string) =>
  customFetch<unknown>(`/api/vendors/products/search?q=${encodeURIComponent(q)}`);
