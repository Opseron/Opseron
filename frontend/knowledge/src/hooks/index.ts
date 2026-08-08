/**
 * Re-exports all knowledge hooks from the shared API client.
 */
export {
  knowledgeKeys,
  useKnowledgeArticles,
  useKnowledgeArticle,
  useCreateKnowledgeArticle,
  useUpdateKnowledgeArticle,
  useDeleteKnowledgeArticle,
  usePublishKnowledgeArticle,
  useKnowledgeArticleVersions,
  useKnowledgeCategories,
  useCreateKnowledgeCategory,
  useKnowledgeSearch,
  useKnowledgePortal,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, knowledgeKeys } from "@workspace/api-client-react";

/** Convenience alias matching old hook name */
export { useKnowledgeArticles as useArticles } from "@workspace/api-client-react";

export function useArticle(id: string) {
  return useQuery({
    queryKey: knowledgeKeys.article(id),
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles/${id}`),
    enabled: !!id,
  });
}

export function useCreateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/knowledge/articles", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: knowledgeKeys.articles() }); toast.success("Article created"); },
    onError: () => toast.error("Failed to create article"),
  });
}

export function useUpdateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: knowledgeKeys.articles() }); toast.success("Article updated"); },
    onError: () => toast.error("Failed to update article"),
  });
}

export function useDeleteArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: knowledgeKeys.articles() }); toast.success("Article deleted"); },
    onError: () => toast.error("Failed to delete article"),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: knowledgeKeys.categories(),
    queryFn: () => customFetch<unknown>("/api/knowledge/categories"),
  });
}

export function usePublicArticles(params?: Record<string, string>) {
  return useQuery({
    queryKey: ["public-articles", params],
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles/public${params ? `?${new URLSearchParams(params)}` : ""}`),
  });
}

export function useRelatedArticles(id: string) {
  return useQuery({
    queryKey: ["related-articles", id],
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles/${id}/related`),
    enabled: !!id,
  });
}

export function useRateArticle(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rating: "helpful" | "not_helpful") =>
      customFetch<unknown>(`/api/knowledge/articles/${id}/rate`, { method: "POST", body: JSON.stringify({ rating }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: knowledgeKeys.article(id) }); toast.success("Thanks for your feedback!"); },
    onError: () => toast.error("Failed to submit rating"),
  });
}

export function useSubmitFeedback(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (helpful: boolean) =>
      customFetch<unknown>(`/api/knowledge/articles/${id}/feedback`, { method: "POST", body: JSON.stringify({ helpful }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: knowledgeKeys.article(id) }); toast.success("Thanks for your feedback!"); },
  });
}
