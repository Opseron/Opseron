import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { useArticle, useSubmitFeedback } from "../hooks";
import { sanitizeHtml } from "@shared/utils/sanitizeHtml";

export default function ArticleView() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: article, isLoading } = useArticle(id!);
  const feedback = useSubmitFeedback(id!);
  const articleData = article as
    | {
        category?: string;
        tags?: string[];
        title?: string;
        authorName?: string;
        updatedAt?: string;
        views?: number;
        content?: string;
      }
    | undefined;

  if (isLoading) return <div className="op-spinner op-spinner--md op-mx-auto op-my-xxl" />;
  if (!articleData) return <div className="op-alert op-alert--danger">{t("knowledge.notFound", "Article not found")}</div>;

  return (
    <div className="op-page op-container op-container--lg op-mx-auto">
      <div className="op-page-header">
        <div>
          <div className="op-inline op-inline--gap-md op-mb-sm">
            {articleData.category && <span className="op-badge op-badge--blue">{String(articleData.category)}</span>}
            {(articleData.tags ?? []).map((tag: string) => <span key={tag} className="op-badge op-badge--gray">{tag}</span>)}
          </div>
          <h1 className="op-page-title">{String(articleData.title)}</h1>
          <p className="op-text-sm op-text-muted op-mt-xs">
            {t("knowledge.by", "By")} {String(articleData.authorName ?? t("knowledge.team", "Team"))} {'\u00B7'} {t("knowledge.updated", "Updated")} {articleData.updatedAt ? format(new Date(String(articleData.updatedAt)), "MMM d, yyyy") : '\u2014'} {'\u00B7'} {Number(articleData.views ?? 0)} {t("knowledge.views", "views")}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" onClick={() => navigate("/knowledge")}>{t("actions.back", "Back")}</button>
          <button className="op-btn op-btn--secondary" onClick={() => navigate(`/knowledge/${id}/edit`)}>{t("actions.edit", "Edit")}</button>
        </div>
      </div>

      <div className="op-section">
        <div className="op-section__body" style={{ lineHeight: 1.8, fontSize: "var(--op-text-base)" }}>
          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(String(articleData.content ?? "").replace(/\n/g, "<br/>")) }} />
        </div>
      </div>

      <div className="op-stack op-stack--xl op-inline--align-center op-text-center" style={{ marginTop: "var(--op-space-10)" }}>
        <p className="op-text-sm op-text-muted">{t("knowledge.wasHelpful", "Was this article helpful?")}</p>
        <div className="op-inline op-inline--gap-lg op-mt-sm">
          <button className="op-btn op-btn--secondary" disabled={feedback.isPending} onClick={() => feedback.mutate(true)}>{t("common.yes", "Yes")}</button>
          <button className="op-btn op-btn--secondary" disabled={feedback.isPending} onClick={() => feedback.mutate(false)}>{t("common.no", "No")}</button>
        </div>
      </div>
    </div>
  );
}