import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useArticles } from "../hooks";
import { format } from "date-fns";
import { BookOpen } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

export default function ArticlesList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "";
  const [search, setSearch] = useState("");
  const params: Record<string, string> = {};
  if (search) params.search = search;
  if (statusFilter) params.status = statusFilter;

  const { data, isLoading } = useArticles(params);
  const articlesPayload = data as
    | Array<Record<string, string | null | undefined>>
    | { articles?: Array<Record<string, string | null | undefined>>; items?: Array<Record<string, string | null | undefined>> }
    | undefined;
  const articles = (Array.isArray(articlesPayload) ? articlesPayload : (articlesPayload?.articles ?? articlesPayload?.items ?? []));

  const publishedCount = articles.filter(a => a.status === "published").length;
  const draftCount = articles.filter(a => a.status === "draft").length;

  return (
    <ListPageLayout
      title={t("knowledge.articles", "Knowledge Base")}
      subtitle={t("knowledge.subtitle", "Find answers, procedures, and best practices")}
      icon={BookOpen}
      onCreateNew={() => navigate("/knowledge/new")}
      createButtonLabel={t("knowledge.createArticle", "New Article")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("actions.search", "Search articles…")}
      isLoading={isLoading}
      showEmptyState={articles.length === 0}
      emptyState={{
        icon: BookOpen,
        title: t("knowledge.noArticles", "No articles yet"),
        description: t("knowledge.noArticlesDesc", "Start building your knowledge base"),
        actions: (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => navigate("/knowledge/new")}
          >
            + {t("knowledge.writeFirst", "Write first article")}
          </button>
        ),
      }}
    >
      <div className="op-stats-strip">
        <div className="op-grid op-grid--3 op-gap-md">
          <div className="op-kpi">
            <span className="op-kpi__label">{t("knowledge.totalArticles", "Total Articles")}</span>
            <span className="op-kpi__value">{articles.length}</span>
          </div>
          <div className="op-kpi">
            <span className="op-kpi__label">{t("status.published", "Published")}</span>
            <span className="op-kpi__value">{publishedCount}</span>
          </div>
          <div className="op-kpi">
            <span className="op-kpi__label">{t("status.draft", "Drafts")}</span>
            <span className="op-kpi__value">{draftCount}</span>
          </div>
        </div>
      </div>

      <div className="op-grid op-grid--auto-fit op-gap-md" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(20rem, 1fr))" }}>
        {articles.map(article => (
          <div
            key={String(article.id)}
            className="op-card op-card--hover op-card--pad-md"
            onClick={() => navigate(`/knowledge/${article.id}`)}
          >
            {article.category && (
              <span className="op-badge op-badge--primary op-mb-sm">
                {String(article.category)}
              </span>
            )}
            <h3 className="op-card__title" style={{ color: "var(--op-accent)" }}>
              {String(article.title)}
            </h3>
            {article.excerpt && (
              <p className="op-card__excerpt op-text-sm op-text-muted op-mb-md" style={{ lineHeight: 1.5 }}>
                {String(article.excerpt).substring(0, 120)}…
              </p>
            )}
            <div className="op-inline op-inline--align-center op-inline--justify-between op-text-xs op-text-muted">
              <span>{String(article.authorName ?? "")}</span>
              <span>{article.updatedAt ? format(new Date(String(article.updatedAt)), "MMM d, yyyy") : ""}</span>
            </div>
          </div>
        ))}
      </div>
    </ListPageLayout>
  );
}