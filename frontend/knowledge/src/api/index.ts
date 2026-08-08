/**
 * Knowledge API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchArticles = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/knowledge/articles${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchArticle = (id: string) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}`);

export const createArticle = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/knowledge/articles", { method: "POST", body: JSON.stringify(data) });

export const updateArticle = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteArticle = (id: string) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "DELETE" });

export const fetchCategories = () =>
  customFetch<unknown>("/api/knowledge/categories");

export const fetchPublicArticles = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/knowledge/articles/public${params ? `?${new URLSearchParams(params)}` : ""}`);

export const rateArticle = (id: string, rating: "helpful" | "not_helpful") =>
  customFetch<unknown>(`/api/knowledge/articles/${id}/rate`, { method: "POST", body: JSON.stringify({ rating }) });

export const fetchRelatedArticles = (id: string) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}/related`);

export const submitFeedback = (id: string, helpful: boolean) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}/feedback`, { method: "POST", body: JSON.stringify({ helpful }) });

export const fetchVersions = (id: string) =>
  customFetch<unknown>(`/api/knowledge/articles/${id}/versions`);
