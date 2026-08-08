import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useTicket, useResolveTicketWithArticle } from "../../hooks";
import { customFetch } from "@workspace/api-client-react";

interface KBArticle {
  id: string;
  title: string;
  category?: string | null;
  excerpt?: string | null;
  summary?: string | null;
  subtitle?: string | null;
}

export default function TicketSuggestedArticlesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: ticket } = useTicket(id ?? "");
  const resolveWithArticle = useResolveTicketWithArticle();
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const suggestedArticles: KBArticle[] = Array.isArray(ticket?.suggestedArticles)
    ? (ticket.suggestedArticles as KBArticle[])
    : [];

  const resolvedByArticleId: string | null = ticket?.resolvedByArticleId
    ? String(ticket.resolvedByArticleId)
    : null;

  const isResolved = ["resolved", "closed"].includes(String(ticket?.status ?? ""));

  const { data: searchResultsRaw, isLoading: isSearching } = useQuery<KBArticle[] | { items?: KBArticle[] }>({
    queryKey: ["kb-search", searchQuery],
    queryFn: () =>
      customFetch<KBArticle[] | { items?: KBArticle[] }>(`/api/knowledge/articles?search=${encodeURIComponent(searchQuery)}&status=published&limit=5`),
    enabled: !!searchQuery,
  });

  const searchResults: KBArticle[] = Array.isArray(searchResultsRaw)
    ? searchResultsRaw
    : ((searchResultsRaw as { items?: KBArticle[] } | undefined)?.items ?? []);

  const handleSolvedByArticle = (articleId: string) => {
    if (!id) return;
    resolveWithArticle.mutate({ id, articleId });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(search.trim());
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Resolved-by banner */}
      {resolvedByArticleId && (
        <div className="op-alert op-alert--success" style={{ padding: "10px 14px" }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>{t("common.ok", "OK")}</span>
          <span style={{ marginLeft: 8 }}>
            {t("tickets.resolvedByArticle", "This ticket was resolved using a knowledge article.")}
          </span>
        </div>
      )}

      {/* Suggested articles from ticket */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">
            {t("tickets.suggestedArticles", "Suggested Articles")}
          </span>
          {suggestedArticles.length > 0 && (
            <span className="op-badge op-badge--info" style={{ fontSize: 11 }}>
              {suggestedArticles.length}
            </span>
          )}
        </div>
        <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
          {suggestedArticles.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13, padding: "1.5rem 1rem" }}>
              <div style={{ fontWeight: 500, marginBottom: 4 }}>
                {t("tickets.noSuggestedArticles", "No suggested articles yet")}
              </div>
              <div style={{ fontSize: 12 }}>
                {t(
                  "tickets.noSuggestedArticlesHint",
                  "Articles are automatically suggested when a ticket is created. Use the search below to find relevant articles."
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {suggestedArticles.map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  onSolved={() => handleSolvedByArticle(article.id)}
                  isSolving={resolveWithArticle.isPending}
                  isResolved={isResolved}
                  isResolvedByThis={resolvedByArticleId === article.id}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Search knowledge base */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">
            {t("tickets.searchKB", "Search Knowledge Base")}
          </span>
        </div>
        <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
          <form onSubmit={handleSearch} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <input
              className="op-input"
              placeholder={t("tickets.searchArticlesPlaceholder", "Search articles...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1 }}
            />
            <button type="submit" className="op-btn op-btn--secondary op-btn--sm" disabled={!search.trim()}>
              {t("actions.search", "Search")}
            </button>
          </form>

          {isSearching && (
            <div className="op-spinner" style={{ margin: "1rem auto" }} />
          )}

          {searchResults && searchResults.length === 0 && searchQuery && (
            <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13 }}>
              {t("tickets.noArticlesFound", 'No articles found for "{{query}}".', { query: searchQuery })}
            </div>
          )}

          {searchResults && searchResults.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {searchResults.map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  onSolved={() => handleSolvedByArticle(article.id)}
                  isSolving={resolveWithArticle.isPending}
                  isResolved={isResolved}
                  isResolvedByThis={resolvedByArticleId === article.id}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ArticleCard({
  article,
  onSolved,
  isSolving,
  isResolved,
  isResolvedByThis,
}: {
  article: KBArticle;
  onSolved: () => void;
  isSolving: boolean;
  isResolved: boolean;
  isResolvedByThis: boolean;
}) {
  const excerpt = article.excerpt ?? article.summary ?? article.subtitle ?? null;

  return (
    <div
      style={{
        border: isResolvedByThis ? "1px solid var(--op-success-bg)" : "1px solid var(--op-border)",
        borderRadius: 8,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        background: isResolvedByThis ? "var(--op-accent-lt)" : undefined,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: "var(--op-text)" }}>
            {article.title}
          </div>
          {article.category && (
            <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>
              {article.category}
            </div>
          )}
          {excerpt && (
            <div
              style={{
                fontSize: 12,
                color: "var(--op-muted)",
                marginTop: 4,
                lineHeight: 1.5,
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {excerpt}
            </div>
          )}
        </div>

        {isResolvedByThis ? (
          <span className="op-badge op-badge--green" style={{ flexShrink: 0 }}>
            Resolved
          </span>
        ) : (
          <button
            type="button"
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={onSolved}
            disabled={isSolving || isResolved}
            style={{ flexShrink: 0, whiteSpace: "nowrap" }}
            title={
              isResolved
                ? "Ticket is already resolved"
                : "Mark this article as the solution and resolve the ticket"
            }
          >
            This solved my issue
          </button>
        )}
      </div>
    </div>
  );
}
