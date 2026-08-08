import React from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

export default function ProjectFilesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("common.files", "Files")}</span>
      </div>
      <div className="op-section-card__body" style={{ padding: 32, textAlign: "center" }}>
        <p style={{ color: "var(--op-muted)", fontSize: 14 }}>
          {t("files.noFiles", "No files attached to this project yet.")}
        </p>
        <p style={{ color: "var(--op-muted)", fontSize: 12, marginTop: 4 }}>
          File attachments are managed via the file-service (project ID: {id}).
        </p>
      </div>
    </div>
  );
}
