/**
 * Shared React Query hooks for knowledge-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const knowledgeKeys = {
  articles:    (p?: Record<string, string>) => ["knowledge-articles", p] as const,
  article:     (id: string)                 => ["knowledge-articles", "detail", id] as const,
  versions:    (id: string)                 => ["knowledge-articles", "versions", id] as const,
  categories:  ()                           => ["knowledge-categories"] as const,
  search:      (q: string)                  => ["knowledge-search", q] as const,
  portal:      ()                           => ["knowledge-portal"] as const,
};

export function useKnowledgeArticles(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.articles(params),
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useKnowledgeArticle(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.article(id),
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateKnowledgeArticle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/knowledge/articles", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: knowledgeKeys.articles() }),
    ...(options as object),
  });
}

export function useUpdateKnowledgeArticle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: knowledgeKeys.article(id) });
      qc.invalidateQueries({ queryKey: knowledgeKeys.articles() });
    },
    ...(options as object),
  });
}

export function useDeleteKnowledgeArticle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/knowledge/articles/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: knowledgeKeys.articles() }),
    ...(options as object),
  });
}

export function usePublishKnowledgeArticle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/knowledge/articles/${id}/publish`, { method: "POST" }),
    onSuccess: (_data: unknown, id: unknown) => {
      qc.invalidateQueries({ queryKey: knowledgeKeys.article(id as string) });
      qc.invalidateQueries({ queryKey: knowledgeKeys.articles() });
    },
    ...(options as object),
  });
}

export function useKnowledgeArticleVersions(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.versions(id),
    queryFn: () => customFetch<unknown>(`/api/knowledge/articles/${id}/versions`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useKnowledgeCategories(options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.categories(),
    queryFn: () => customFetch<unknown>("/api/knowledge/categories"),
    ...(options as object),
  });
}

export function useCreateKnowledgeCategory(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/knowledge/categories", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: knowledgeKeys.categories() }),
    ...(options as object),
  });
}

export function useKnowledgeSearch(q: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.search(q),
    queryFn: () => customFetch<unknown>(`/api/knowledge/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 2,
    ...(options as object),
  });
}

export function useKnowledgePortal(options?: UseQueryOptions) {
  return useQuery({
    queryKey: knowledgeKeys.portal(),
    queryFn: () => customFetch<unknown>("/api/knowledge/portal"),
    ...(options as object),
  });
}
