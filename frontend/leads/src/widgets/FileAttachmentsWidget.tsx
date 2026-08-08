import React from "react";
import { useTranslation } from "react-i18next";
import { FileAttachments } from "../components/FileAttachments";
import type { AttachedFile } from "../components/FileAttachments";

interface FileAttachmentsData {
  files?: AttachedFile[];
  totalCount?: number;
}

export function FileAttachmentsWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as FileAttachmentsData | null;
  const files = d?.files ?? (Array.isArray(data) ? (data as AttachedFile[]) : []);

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadAttachments", "Failed to load attachments")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.fileAttachments", "File Attachments")}</div>
        {files.length > 0 && (
          <span style={{ fontSize: 11, color: "var(--op-muted)" }}>{files.length} file{files.length !== 1 ? "s" : ""}</span>
        )}
      </div>
      <FileAttachments files={files} isLoading={isLoading} />
    </div>
  );
}
