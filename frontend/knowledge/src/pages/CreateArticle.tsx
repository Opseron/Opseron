import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateArticle, useCategories } from "../hooks";

export default function CreateArticle() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createArticle = useCreateArticle();
  const { data: cats } = useCategories();
  type CategoryOption = string | { id: string; name: string };
  const categoriesPayload = cats as { categories?: CategoryOption[] } | CategoryOption[] | undefined;
  const categories: CategoryOption[] = (Array.isArray(categoriesPayload) ? categoriesPayload : (categoriesPayload?.categories ?? []));

  const [form, setForm] = useState({
    title: "", category: "", tags: "", content: "", status: "draft" as "draft" | "published",
    type: "how_to" as string,
  });

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  async function handleSubmit(e: React.FormEvent, status: "draft" | "published") {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;
    const tags = form.tags.split(",").map(t => t.trim()).filter(Boolean);
    const result = await createArticle.mutateAsync({ ...form, tags, status, categoryId: form.category || null });
    const resultPayload = result as { article?: { id?: string }; id?: string } | undefined;
    navigate(`/knowledge/${resultPayload?.article?.id ?? resultPayload?.id}`);
  }

  return (
    <div className="op-page" style={{ maxWidth: "56rem" }}>
      <div className="op-page-header">
        <h1 className="op-page-title">{t("knowledge.createArticle", "New Article")}</h1>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" disabled={createArticle.isPending} onClick={e => handleSubmit(e as React.FormEvent, "draft")}>{t("knowledge.saveDraft", "Save Draft")}</button>
          <button className="op-btn op-btn--primary" disabled={createArticle.isPending} onClick={e => handleSubmit(e as React.FormEvent, "published")}>{t("actions.publish", "Publish")}</button>
        </div>
      </div>
      <div className="op-section">
        <div className="op-section__body op-stack op-stack--lg">
          <FormField label={t("knowledge.articleTitle", "Article title")} required>
            <input className="op-input op-input--lg" value={form.title} onChange={set("title")} placeholder={t("knowledge.articleTitlePlaceholder", "Article title…")} required />
          </FormField>
          <div className="op-grid op-grid--3" style={{ gap: "var(--op-space-4)" }}>
            <FormField label={t("common.type", "Type")}>
              <select className="op-select" value={form.type} onChange={set("type")}>
                <option value="how_to">{t("knowledge.howTo", "How-To")}</option>
                <option value="troubleshooting">{t("knowledge.troubleshooting", "Troubleshooting")}</option>
                <option value="reference">{t("knowledge.reference", "Reference")}</option>
                <option value="deployment_guide">{t("knowledge.deploymentGuide", "Deployment Guide")}</option>
                <option value="architecture">{t("knowledge.architecture", "Architecture")}</option>
                <option value="release_note">{t("knowledge.releaseNote", "Release Note")}</option>
              </select>
            </FormField>
            <FormField label={t("common.category", "Category")}>
              <select className="op-select" value={form.category} onChange={set("category")}>
                <option value="">{t("knowledge.uncategorized", "Uncategorized")}</option>
                {categories.map((c) => {
                  const id = typeof c === "string" ? c : c.id;
                  const name = typeof c === "string" ? c : c.name;
                  return <option key={id} value={id}>{name}</option>;
                })}
              </select>
            </FormField>
            <FormField label={t("common.tags", "Tags")} hint={t("knowledge.tagsHint", "Comma-separated")}>
              <input className="op-input" value={form.tags} onChange={set("tags")} placeholder="networking, cisco, installation…" />
            </FormField>
          </div>
          <FormField label={t("knowledge.content", "Content")} required>
            <textarea className="op-input op-input--mono op-input--textarea-lg" rows={20} value={form.content} onChange={set("content")} placeholder={t("knowledge.contentPlaceholder", "Write your article content here…")} required />
          </FormField>
        </div>
      </div>
    </div>
  );
}