import React, { useRef } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { File, FileImage, FileText, Upload, Trash2, Download } from "lucide-react";
import { toast } from "sonner";
import { useTicketFiles, useUploadTicketFile, useDeleteTicketFile } from "../../hooks";
import { downloadTicketFile } from "../../api";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith("image/")) return FileImage;
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) return FileText;
  return File;
}

interface TicketFile {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  confirmedAt?: string;
  createdAt?: string;
}

export default function TicketFilesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error } = useTicketFiles(id ?? "");
  const uploadMutation = useUploadTicketFile(id ?? "");
  const deleteMutation = useDeleteTicketFile(id ?? "");

  const files: TicketFile[] = Array.isArray(data) ? data : [];
  const fetchError = error as Error | undefined;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadMutation.mutateAsync(file);
    } catch {
      toast.error(t("files.uploadFailed", "Failed to upload file"));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = (fileId: string, fileName: string) => {
    if (window.confirm(t("files.deleteConfirm", "Delete {{name}}?", { name: fileName }))) {
      deleteMutation.mutate(fileId);
    }
  };

  const handleDownload = async (fileId: string, _fileName: string) => {
    try {
      const result = await downloadTicketFile(fileId);
      const { downloadUrl } = result as { downloadUrl: string };
      if (downloadUrl) window.open(downloadUrl, "_blank");
    } catch {
      toast.error(t("files.downloadFailed", "Failed to download file"));
    }
  };

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("common.files", "Files")}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={handleUpload}
            disabled={uploadMutation.isPending}
          />
          <button
            className="op-btn op-btn--primary op-btn--sm"
            disabled={uploadMutation.isPending}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} style={{ marginRight: 4 }} />
            {uploadMutation.isPending ? t("common.uploading", "Uploading…") : t("common.upload", "Upload")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="op-section-card__body" style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: 8 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={{ height: 48, background: "var(--op-bg)", borderRadius: 6 }} />
          ))}
        </div>
      ) : fetchError ? (
        <div className="op-section-card__body" style={{ padding: "2rem", textAlign: "center" }}>
          <p style={{ color: "var(--op-danger)", fontSize: 14 }}>{t("common.error", "Error loading files")}</p>
          <p style={{ color: "var(--op-muted)", fontSize: 12, marginTop: 4 }}>{fetchError.message}</p>
        </div>
      ) : files.length === 0 ? (
        <div className="op-section-card__body" style={{ padding: 32, textAlign: "center" }}>
          <File size={40} style={{ color: "var(--op-muted)", margin: "0 auto 12px", display: "block" }} />
          <p style={{ color: "var(--op-muted)", fontSize: 14 }}>
            {t("files.noFiles", "No files attached to this ticket yet.")}
          </p>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            style={{ marginTop: 12 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} style={{ marginRight: 4 }} />
            {t("common.upload", "Upload Files")}
          </button>
        </div>
      ) : (
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {files.map((f, i) => {
            const Icon = getFileIcon(f.mimeType);
            return (
              <div
                key={f.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  padding: "0.75rem 1rem",
                  borderBottom: i < files.length - 1 ? "1px solid var(--op-border-light)" : "none",
                }}
              >
                <Icon size={20} style={{ color: "var(--op-muted)", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, fontSize: "0.875rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.fileName}
                  </div>
                  <div style={{ display: "flex", gap: "0.75rem", fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>
                    <span>{f.mimeType}</span>
                    <span>{formatFileSize(f.sizeBytes)}</span>
                    {f.confirmedAt && <span>{new Date(f.confirmedAt).toLocaleDateString()}</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    aria-label={t("common.download", "Download")}
                    onClick={() => handleDownload(f.id, f.fileName)}
                  >
                    <Download size={14} />
                  </button>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ color: "var(--op-danger)" }}
                    aria-label={t("common.delete", "Delete")}
                    disabled={deleteMutation.isPending}
                    onClick={() => handleDelete(f.id, f.fileName)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
