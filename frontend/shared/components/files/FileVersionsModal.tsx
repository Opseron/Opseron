import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { customFetch } from "@workspace/api-client-react";
import { Modal } from "../ui/Modal";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FileVersion {
  id: string;
  versionNumber: number;
  sizeBytes?: number | null;
  contentType?: string | null;
  uploadedBy?: string | null;
  status?: string | null;
  confirmedAt?: string | null;
  createdAt?: string | null;
}

interface FileVersionsModalProps {
  open: boolean;
  fileId: string;
  fileName: string;
  latestVersion: number;
  onRestored?: () => void;
  onDeleted?: () => void;
  onClose: () => void;
}

// ─── FileVersionsModal ────────────────────────────────────────────────────────

/**
 * Version-history drawer for entity attachments. Lists every revision from
 * files_file_versions, allows restoring an older version (re-points the
 * attachment to that object) and deleting individual non-current versions.
 * Mutations require the same permission as the attachment download.
 */
export function FileVersionsModal({
  open,
  fileId,
  fileName,
  latestVersion,
  onRestored,
  onDeleted,
  onClose }: FileVersionsModalProps) {
  const { t } = useTranslation();
  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const data = await customFetch<{ latestVersion: number; versions: FileVersion[] }>(
        `/api/files/${fileId}/versions`,
        { responseType: "json" },
      );
      setVersions(data.versions ?? []);
    } catch (e) {
      setError((e as { message?: string })?.message ?? t("files.versionsLoadFailed", "Failed to load versions"));
    } finally {
      setLoading(false);
    }
  }, [open, fileId, t]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const restore = async (versionNumber: number) => {
    setBusy(true);
    setError(null);
    try {
      await customFetch(`/api/files/${fileId}/versions/restore`, {
        method: "POST",
        body: JSON.stringify({ version: versionNumber }),
      });
      await load();
      onRestored?.();
    } catch (e) {
      setError((e as { message?: string })?.message ?? t("files.restoreFailed", "Failed to restore version"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (versionNumber: number) => {
    if (!window.confirm(t("files.confirmDeleteVersion", "Delete this version?"))) return;
    setBusy(true);
    setError(null);
    try {
      await customFetch(`/api/files/${fileId}/versions/${versionNumber}`, { method: "DELETE" });
      await load();
      onDeleted?.();
    } catch (e) {
      setError((e as { message?: string })?.message ?? t("files.deleteVersionFailed", "Failed to delete version"));
    } finally {
      setBusy(false);
    }
  };

  const openDownload = async (versionNumber: number) => {
    try {
      const data = await customFetch<{ downloadUrl?: string }>(
        `/api/files/${fileId}/versions/${versionNumber}`,
        { responseType: "json" },
      );
      if (data?.downloadUrl) window.open(data.downloadUrl, "_blank", "noreferrer");
    } catch {
      // silently ignore download failures
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${fileName} — ${t("files.versionHistory", "Version History")}`}
      size="md"
      footer={
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", width: "100%" }}>
          <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={onClose} disabled={busy}>
            {t("common.close", "Close")}
          </button>
        </div>
      }
    >
      {error && (
        <div style={{ marginBottom: "0.75rem", padding: "0.5rem 0.75rem", borderRadius: "var(--op-radius-md)", background: "var(--op-danger-bg, rgba(190, 18, 60, 0.08))", color: "var(--op-danger)", fontSize: "0.8rem" }}>
          {error}
        </div>
      )}

      {loading && <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)" }}>{t("files.loading", "Loading…")}</div>}

      {!loading && versions.length === 0 && (
        <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)" }}>
          {t("files.noVersions", "No prior versions — the current upload is version 1.")}
        </div>
      )}

      {!loading && versions.length > 0 && (
        <div style={{ maxHeight: "55vh", overflowY: "auto" }}>
          {versions.map((v) => {
            const isCurrent = v.versionNumber === latestVersion;
            return (
              <div
                key={v.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  padding: "0.75rem 0",
                  borderBottom: "1px solid var(--op-gray-100)",
                }}
              >
                <span
                  style={{
                    flexShrink: 0,
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: isCurrent ? "var(--op-accent)" : "var(--op-muted)",
                    background: isCurrent ? "var(--op-accent-lt)" : "var(--op-gray-100)",
                  }}
                >
                  v{v.versionNumber}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--op-text)" }}>
                    {v.contentType ?? "application/octet-stream"}
                    {isCurrent && (
                      <span style={{ marginLeft: "0.5rem", fontSize: "0.7rem", fontWeight: 600, color: "var(--op-accent)" }}>
                        {t("files.current", "Current")}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                    {v.sizeBytes != null ? `${(v.sizeBytes / 1024).toFixed(1)} KB` : ""}
                    {v.confirmedAt && <span> · {new Date(v.confirmedAt).toLocaleString()}</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}>
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--sm"
                    disabled={busy}
                    onClick={() => void openDownload(v.versionNumber)}
                    aria-label={t("files.downloadVersion", "Download this version")}
                  >
                    {t("files.download", "Download")}
                  </button>
                  {!isCurrent && (
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--sm"
                      disabled={busy}
                      onClick={() => void restore(v.versionNumber)}
                    >
                      {t("files.restore", "Restore")}
                    </button>
                  )}
                  {!isCurrent && (
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--danger op-btn--sm"
                      disabled={busy}
                      onClick={() => void remove(v.versionNumber)}
                      aria-label={t("files.deleteVersion", "Delete this version")}
                    >
                      {t("common.delete", "Delete")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
