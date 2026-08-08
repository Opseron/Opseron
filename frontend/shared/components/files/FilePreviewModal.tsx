import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { customFetch } from "@workspace/api-client-react";
import { Modal } from "../ui/Modal";
import { AlertTriangle } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PreviewableFile {
  id: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  latestVersion?: number | null;
}

interface FilePreviewModalProps {
  open: boolean;
  file: PreviewableFile | null;
  onClose: () => void;
}

type PreviewKind = "image" | "pdf" | "text" | null;

function previewKind(mimeType?: string | null): PreviewKind {
  const mime = (mimeType ?? "").toLowerCase();
  if (!mime) return null;
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("text/")) return "text";
  return null;
}

// ─── FilePreviewModal ─────────────────────────────────────────────────────────

/**
 * Inline preview for entity attachments. Images and PDFs are streamed from the
 * files-service preview endpoint and rendered via an object URL; text-like
 * files render the truncated server-side text. Unsupported types show a
 * download fallback.
 */
export function FilePreviewModal({ open, file, onClose }: FilePreviewModalProps) {
  const { t } = useTranslation();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  const fileId = file?.id;
  const kind = file ? previewKind(file.mimeType) : null;

  useEffect(() => {
    if (!open || !fileId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setText(null);
    setTruncated(false);

    const revoke = () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
        setObjectUrl(null);
      }
    };
    revoke();

    (async () => {
      try {
        if (kind === "text") {
          const data = await customFetch<{ text?: string; truncated?: boolean }>(
            `/api/files/${fileId}/preview`,
            { responseType: "json" },
          );
          if (cancelled) return;
          setText(data.text ?? "");
          setTruncated(Boolean(data.truncated));
        } else {
          const blob = await customFetch<Blob>(`/api/files/${fileId}/preview`, { responseType: "blob" });
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          objectUrlRef.current = url;
          setObjectUrl(url);
        }
      } catch (e) {
        if (cancelled) return;
        setError((e as { message?: string })?.message ?? t("files.previewFailed", "Preview unavailable"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [open, fileId, kind, t]);

  const downloadUrl = fileId ? `/api/files/${fileId}/download` : undefined;

  const handleDownload = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!downloadUrl) return;
    void customFetch<{ downloadUrl?: string }>(downloadUrl, { responseType: "json" })
      .then((d) => {
        if (d?.downloadUrl) window.open(d.downloadUrl, "_blank", "noreferrer");
      })
      .catch(() => undefined);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={file?.fileName ?? t("files.preview", "Preview")}
      size="lg"
      footer={
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", width: "100%" }}>
          {downloadUrl && (
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={handleDownload}>
              {t("files.download", "Download")}
            </button>
          )}
          <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={onClose}>
            {t("common.close", "Close")}
          </button>
        </div>
      }
    >
      <div
        style={{
          minHeight: 320,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--op-bg)",
          borderRadius: "var(--op-radius-lg)",
          overflow: "auto",
        }}
      >
        {loading && <span style={{ color: "var(--op-muted)" }}>{t("files.loadingPreview", "Loading preview…")}</span>}

        {!loading && error && (
          <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)" }}>
            <div style={{ marginBottom: "0.5rem" }}><AlertTriangle size={24} color="var(--op-warning)" /></div>
            <div>{error}</div>
          </div>
        )}

        {!loading && !error && kind === "image" && objectUrl && (
          <img
            src={objectUrl}
            alt={file?.fileName ?? ""}
            style={{ maxWidth: "100%", maxHeight: "65vh", objectFit: "contain" }}
          />
        )}

        {!loading && !error && kind === "pdf" && objectUrl && (
          <iframe
            src={objectUrl}
            title={file?.fileName ?? ""}
            style={{ width: "100%", height: "65vh", border: 0, background: "var(--op-surface)" }}
          />
        )}

        {!loading && !error && kind === "text" && text != null && (
          <pre
            style={{
              margin: 0,
              padding: "1rem",
              width: "100%",
              maxHeight: "65vh",
              overflow: "auto",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily: "var(--op-font-mono)",
              fontSize: "0.85rem",
              color: "var(--op-text)",
            }}
          >
            {text}
          </pre>
        )}

        {!loading && !error && kind === "text" && text != null && truncated && (
          <div style={{ padding: "0.5rem 1rem", fontSize: "0.75rem", color: "var(--op-muted)" }}>
            {t("files.previewTruncated", "Preview truncated at 500 KB — download to view the full file.")}
          </div>
        )}

        {!loading && !error && kind == null && (
          <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)" }}>
            <div>{t("files.noPreview", "This file type cannot be previewed inline.")}</div>
            {downloadUrl && <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={handleDownload}>{t("files.download", "Download")}</button>}
          </div>
        )}
      </div>
    </Modal>
  );
}
