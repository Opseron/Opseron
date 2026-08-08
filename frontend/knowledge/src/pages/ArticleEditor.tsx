import React, { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateArticle, useUpdateArticle, useArticle, useCategories } from "../hooks";

interface Category {
  id: string;
  name: string;
}

export default function ArticleEditor() {
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const navigate = useNavigate();
  const createArticle = useCreateArticle();
  const updateArticle = useUpdateArticle();
  const { data: existing, isLoading: loadingArticle } = useArticle(id ?? "");
  const { data: catsData } = useCategories();
  const existingArticle = existing as Record<string, unknown> | undefined;
  const categoriesPayload = catsData as Category[] | { categories?: Category[] } | undefined;

  const categories: Category[] = Array.isArray(categoriesPayload)
    ? categoriesPayload
    : (categoriesPayload?.categories ?? []);

  const [form, setForm] = useState({
    title: "",
    content: "",
    summary: "",
    categoryId: "",
    tags: "",
    isPublic: false,
    type: "how_to" as string,
    status: "draft" as "draft" | "published",
  });

  useEffect(() => {
    if (existingArticle && isEdit) {
      const timer = setTimeout(() => setForm({
        title: String(existingArticle.title ?? ""),
        content: String(existingArticle.content ?? ""),
        summary: String(existingArticle.summary ?? ""),
        categoryId: String(existingArticle.categoryId ?? existingArticle.category_id ?? ""),
        tags: (Array.isArray(existingArticle.tags) ? existingArticle.tags : []).join(", "),
        isPublic: Boolean(existingArticle.isPublic ?? existingArticle.is_public ?? false),
        type: String(existingArticle.type ?? "how_to"),
        status: (existingArticle.status as "draft" | "published") ?? "draft",
      }), 0);
      return () => clearTimeout(timer);
    }
  }, [existingArticle, isEdit]);

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  async function handleSubmit(e: React.FormEvent, status: "draft" | "published") {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;
    const tags = form.tags.split(",").map(t => t.trim()).filter(Boolean);
    const payload = {
      ...form,
      tags,
      status,
      categoryId: form.categoryId || null,
    };
    if (isEdit) {
      await updateArticle.mutateAsync({ id: id!, ...payload });
      navigate(`/knowledge/articles/${id}`);
    } else {
      const result = await createArticle.mutateAsync(payload);
      const resultPayload = result as { article?: { id?: string }; id?: string } | undefined;
      navigate(`/knowledge/articles/${resultPayload?.article?.id ?? resultPayload?.id}`);
    }
  }

  const isPending = createArticle.isPending || updateArticle.isPending;

  if (isEdit && loadingArticle) {
    return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;
  }

  return (
    <div className="op-page" style={{ maxWidth: "56rem" }}>
      <div className="op-page-header">
        <h1 className="op-page-title">{isEdit ? "Edit Article" : "New Article"}</h1>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" disabled={isPending} onClick={e => handleSubmit(e as React.FormEvent, "draft")}>
            Save Draft
          </button>
          <button className="op-btn op-btn--primary" disabled={isPending} onClick={e => handleSubmit(e as React.FormEvent, "published")}>
            Publish
          </button>
        </div>
      </div>

      <div className="op-section">
        <div className="op-section__body op-stack op-stack--lg">
          <FormField label="Article title" required>
            <input
              className="op-input op-input--lg"
              value={form.title}
              onChange={set("title")}
              placeholder="Article title…"
              required
            />
          </FormField>

          <FormField label="Summary / Excerpt">
            <input
              className="op-input"
              value={form.summary}
              onChange={set("summary")}
              placeholder="Brief description shown in article lists…"
            />
          </FormField>

          <div className="op-grid op-grid--3" style={{ gap: "var(--op-space-4)" }}>
            <FormField label="Type">
              <select className="op-select" value={form.type} onChange={set("type")}>
                <option value="how_to">How-To</option>
                <option value="troubleshooting">Troubleshooting</option>
                <option value="reference">Reference</option>
                <option value="deployment_guide">Deployment Guide</option>
                <option value="architecture">Architecture</option>
                <option value="release_note">Release Note</option>
              </select>
            </FormField>

            <FormField label="Category">
              <select className="op-select" value={form.categoryId} onChange={set("categoryId")}>
                <option value="">Uncategorized</option>
                {categories.map((c: Category) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </FormField>

            <FormField label="Tags" hint="Comma-separated">
              <input
                className="op-input"
                value={form.tags}
                onChange={set("tags")}
                placeholder="networking, setup, guide…"
              />
            </FormField>
          </div>

          <div className="op-inline op-inline--align-center op-inline--gap-md">
            <label className="op-inline op-inline--align-center op-inline--gap-sm op-text-sm" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.isPublic}
                onChange={e => setForm(p => ({ ...p, isPublic: e.target.checked }))}
              />
              Public article (visible without login)
            </label>
          </div>

          <FormField label="Content" required>
            <textarea
              className="op-input op-input--mono op-input--textarea-lg"
              rows={24}
              value={form.content}
              onChange={set("content")}
              placeholder="Write your article content here… (HTML or plain text)"
              required
            />
          </FormField>
        </div>
      </div>
    </div>
  );
}