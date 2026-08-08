import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { customFetch } from "@workspace/api-client-react";

interface PortalArticle {
  id: string;
  title: string;
  summary: string | null;
  type: string;
  categoryId: string | null;
  tags: string[] | null;
  helpfulVotes: number;
  unhelpfulVotes: number;
  publishedAt: string | null;
}

interface PortalResponse {
  tenantSlug: string;
  articles: PortalArticle[];
}

export default function KnowledgePortal() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, isError } = useQuery<PortalResponse>({
    queryKey: ["knowledge-portal", tenantSlug, debouncedSearch],
    queryFn: () => {
      const params = debouncedSearch ? `?q=${encodeURIComponent(debouncedSearch)}` : "";
      return customFetch<PortalResponse>(`/api/knowledge/portal/${tenantSlug}/articles${params}`);
    },
    enabled: !!tenantSlug,
  });

  const articles = data?.articles ?? [];

  return (
    <div className="op-page op-page--full-height op-bg-base">
      <header className="op-page-hero op-page-hero--primary op-text-center">
        <h1 className="op-page-hero__title">Help Center</h1>
        <p className="op-page-hero__subtitle">Browse our knowledge base for answers and guides.</p>
        <div className="op-page-hero__search">
          <input
            className="op-input op-input--lg"
            placeholder="Search articles…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Search knowledge base"
          />
        </div>
      </header>

      <main className="op-page-main op-container op-container--lg op-py-xl">
        {isLoading ? (
          <div className="op-empty-state">
            <div className="op-spinner op-spinner--lg" />
            <p className="op-empty-state__description op-text-muted">Loading articles…</p>
          </div>
        ) : isError ? (
          <div className="op-empty-state">
            <p className="op-empty-state__title op-text-danger">Failed to load articles. Please try again.</p>
          </div>
        ) : articles.length === 0 ? (
          <div className="op-empty-state">
            <p className="op-empty-state__title op-text-muted">{debouncedSearch ? `No results for "${debouncedSearch}"` : "No published articles yet."}</p>
          </div>
        ) : (
          <>
            <p className="op-text-sm op-text-muted op-mb-md">
              {articles.length} article{articles.length !== 1 ? "s" : ""}
              {debouncedSearch ? ` matching "${debouncedSearch}"` : ""}
            </p>
            <div className="op-stack op-stack--md">
              {articles.map(article => (
                <article
                  key={article.id}
                  className="op-card op-card--pad-md op-card--hover"
                >
                  <div className="op-inline op-inline--justify-between op-inline--align-start">
                    <div className="op-stack op-stack--sm" style={{ flex: 1 }}>
                      <h3 className="op-card__title">{article.title}</h3>
                      {article.summary && (
                        <p className="op-card__summary op-text-sm op-text-muted op-mb-md" style={{ lineHeight: 1.5 }}>
                          {article.summary}
                        </p>
                      )}
                      <div className="op-inline op-inline--wrap op-inline--gap-md op-text-xs op-text-muted">
                        <span style={{ textTransform: "capitalize" }}>{article.type.replace(/_/g, " ")}</span>
                        {article.publishedAt && (
                          <span>{format(new Date(article.publishedAt), "MMM d, yyyy")}</span>
                        )}
                        {(article.helpfulVotes > 0 || article.unhelpfulVotes > 0) && (
                          <span>Helpful: {article.helpfulVotes} Not helpful: {article.unhelpfulVotes}</span>
                        )}
                        {(Array.isArray(article.tags) ? article.tags : []).map(tag => (
                          <span key={tag} className="op-badge op-badge--gray">{tag}</span>
                        ))}
                      </div>
                    </div>
                    <a
                      href={`/portal/${tenantSlug}/knowledge/${article.id}`}
                      className="op-btn op-btn--link op-btn--sm op-text-sm"
                    >
                      Read
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}