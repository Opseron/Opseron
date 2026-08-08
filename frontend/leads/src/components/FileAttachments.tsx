import React, { useRef, useState } from "react";
import { format } from "date-fns";
import { useTranslation } from "react-i18next";

export interface AttachedFile {
  id: string;
  name: string;
  size?: number;
  mimeType?: string;
  url?: string;
  uploadedBy?: string;
  uploadedByName?: string;
  uploadedAt: string;
}

interface FileAttachmentsProps {
  files: AttachedFile[];
  isLoading?: boolean;
  onUpload?: (file: File) => void;
  onDelete?: (fileId: string) => void;
  isUploading?: boolean;
}

function formatBytes(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(mimeType?: string, name?: string) {
  const ext = name?.split(".").pop()?.toLowerCase() ?? "";
  if (mimeType?.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) return "IMG";
  if (mimeType === "application/pdf" || ext === "pdf") return "PDF";
  if (["doc", "docx"].includes(ext) || mimeType?.includes("word")) return "DOC";
  if (["xls", "xlsx"].includes(ext) || mimeType?.includes("spreadsheet")) return "XLS";
  if (["ppt", "pptx"].includes(ext) || mimeType?.includes("presentation")) return "PPT";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "ZIP";
  return "FILE";
}

function SkeletonFile() {
  return (
    <div className="op-file-item">
      <div className="op-file-item__icon op-bg-elevated" style={{ width: 36, height: 36, borderRadius: "var(--op-radius-sm)" }} />
      <div className="op-flex-1 op-min-w-0">
        <div className="op-skeleton-bar op-skeleton-bar--h4" style={{ width: "50%" }} />
        <div className="op-skeleton-bar op-skeleton-bar--h4 op-mt-1" style={{ width: "30%" }} />
      </div>
    </div>
  );
}

export function FileAttachments({ files, isLoading, onUpload, onDelete, isUploading }: FileAttachmentsProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [_dragOver, setDragOver] = useState(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file && onUpload) onUpload(file);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && onUpload) onUpload(file);
  }

  return (
    <div>
      {/* Upload area */}
      {onUpload && (
        <div
          className="op-file-upload"
          onClick={() => inputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="op-file-upload__icon">{isUploading ? "..." : "FILE"}</div>
          <div className="op-file-upload__text">
            {isUploading ? "Uploading…" : "Drop a file here or click to upload"}
          </div>
          <div className="op-file-upload__hint">Any file type up to 25 MB</div>
          <input
            ref={inputRef}
            type="file"
            style={{ display: "none" }}
            onChange={handleFileChange}
            disabled={isUploading}
          />
        </div>
      )}

      {/* File list */}
      {isLoading ? (
        <div className="op-flex-gap-2 op-flex-col">
          {[1, 2].map(i => <SkeletonFile key={i} />)}
        </div>
      ) : files.length === 0 ? (
        <div className="op-file-empty">
          <div className="op-file-empty__icon">FILE</div>
          <div className="op-file-empty__title">{t("common.noFilesAttached", "No files attached")}</div>
          <div className="op-file-empty__hint">
            {onUpload ? t("leads.uploadFileToStart", "Upload a file to get started.") : t("leads.noFilesAttachedToLead", "No files have been attached to this lead.")}
          </div>
        </div>
      ) : (
        <div className="op-file-list">
          {files.map(file => (
            <div key={file.id} className="op-file-item">
              <div className="op-file-item__icon" style={{ background: "var(--op-gray-50)", borderColor: "var(--op-border)" }}>
                {fileIcon(file.mimeType, file.name)}
              </div>

              <div className="op-flex-1 op-min-w-0">
                <div className="op-file-item__name">
                  {file.url ? (
                    <a href={file.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--op-accent)", textDecoration: "none" }}
                      onClick={e => e.stopPropagation()}>
                      {file.name}
                    </a>
                  ) : file.name}
                </div>
                <div className="op-file-item__meta">
                  {[
                    formatBytes(file.size),
                    file.uploadedByName ?? file.uploadedBy,
                    file.uploadedAt ? format(new Date(file.uploadedAt), "MMM d, yyyy") : null,
                  ].filter(Boolean).join(" · ")}
                </div>
              </div>

              {onDelete && (
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  style={{ color: "var(--op-badge-red)", padding: "4px 8px", flexShrink: 0 }}
                  onClick={() => { if (confirm(`Delete "${file.name}"?`)) onDelete(file.id); }}
                  title={t("actions.delete", "Delete")}
                >
                  {t("actions.delete", "Delete")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}