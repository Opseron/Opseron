import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";

interface ArticleVersion {
  id: string;
  articleId: string;
  authorId: string;
  content: string;
  version: number;
  changeSummary: string | null;
  createdAt: string;
}

export default function ArticleVersions() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [previewVersion, setPreviewVersion] = useState<ArticleVersion | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<ArticleVersion | null>(null);

  const { data: versions = [], isLoading } = useQuery<ArticleVersion[]>({
    queryKey: ["article-versions", id],
    queryFn: () => api.get(`/api/knowledge/${id}/versions`).then(r => r.data),
    enabled: !!id,
  });

  const restoreMutation = useMutation({
    mutationFn: (versionId: string) =>
      api.post(`/api/knowledge/${id}/versions/${versionId}/restore`).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["article-versions", id] });
      qc.invalidateQueries({ queryKey: ["article", id] });
      setConfirmRestore(null);
      navigate(`/knowledge/${id}`);
    },
  });

  const sorted = [...versions].sort((a, b) => b.version - a.version);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/knowledge/${id}`)}>
            &larr; Back to Article
          </button>
          <h1 className="page-title op-mt-md">{t("knowledge.articleVersions")}</h1>
          <p className="op-page-subtitle">{versions.length} saved version{versions.length !== 1 ? "s" : ""}</p>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner op-spinner--md op-mx-auto op-my-xxl" />
      ) : sorted.length === 0 ? (
        <div className="op-card op-card--pad-lg op-text-center op-text-muted">
          No previous versions found.
        </div>
      ) : (
        <div className="op-stack op-stack--md">
          {sorted.map((v, idx) => (
            <div key={v.id} className="op-card op-card--pad-md">
              <div className="op-inline op-inline--justify-between">
                <div>
                  <div className="op-inline op-inline--gap-lg">
                    <span style={{ fontWeight: 600 }}>Version {v.version}</span>
                    {idx === 0 && <span className="op-badge op-badge--green">Latest</span>}
                  </div>
                  <p className="op-text-sm op-text-muted op-mt-xs">
                    {format(new Date(v.createdAt), "MMM d, yyyy 'at' h:mm a")}
                    {v.changeSummary && <span> {'\u2014'} {v.changeSummary}</span>}
                  </p>
                </div>
                <div className="op-inline op-inline--gap-md">
                  <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPreviewVersion(v)}>
                    {t("actions.preview")}
                  </button>
                  {idx !== 0 && (
                    <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setConfirmRestore(v)}>
                      Restore
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewVersion && (
        <div className="op-overlay op-overlay--blur" onClick={() => setPreviewVersion(null)}>
          <div
            className="op-card op-card--pad-lg"
            style={{ maxWidth: "48rem", width: "90%", maxHeight: "80vh", overflow: "auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-inline op-inline--justify-between op-mb-md">
              <h3>Version {previewVersion.version} Preview</h3>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPreviewVersion(null)}>{t("actions.close")}</button>
            </div>
            <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "var(--op-text-sm)" }}>
              {previewVersion.content}
            </pre>
          </div>
        </div>
      )}

      {confirmRestore && (
        <div className="op-overlay" onClick={() => setConfirmRestore(null)}>
          <div className="op-card op-card--pad-lg" style={{ maxWidth: "28rem", width: "90%" }}>
            <h3 style={{ marginBottom: "var(--op-space-3)" }}>Restore Version {confirmRestore.version}?</h3>
            <p className="op-text-sm op-text-muted" style={{ marginBottom: "var(--op-space-5)" }}>
              This will create a new version with the content from version {confirmRestore.version}.
              The current version will be preserved in history.
            </p>
            <div className="op-inline op-inline--gap-lg">
              <button
                className="op-btn op-btn--primary"
                onClick={() => restoreMutation.mutate(confirmRestore.id)}
                disabled={restoreMutation.isPending}
              >
                {restoreMutation.isPending ? t("actions.loading") : "Restore"}
              </button>
              <button className="op-btn op-btn--ghost" onClick={() => setConfirmRestore(null)}>{t("actions.cancel")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}