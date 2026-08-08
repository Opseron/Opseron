import { useEffect, useState } from "react";
import api from "../../lib/apiClient";

const FILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve an avatar/profile-photo value to a directly renderable URL.
 *
 * avatarUrl may be:
 *   - a UUID fileId from the new upload flow -> resolved via /api/files/{id}/download
 *   - a legacy full URL -> passed through as-is
 *   - null/undefined -> stays null (caller renders initials)
 */
export function useResolvedAvatar(avatarUrl?: string | null): string | null {
  const isFileId = typeof avatarUrl === "string" && FILE_ID_RE.test(avatarUrl);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [prevAvatar, setPrevAvatar] = useState(avatarUrl);

  // Reset the resolved download URL when the avatar value changes (React 19
  // "adjusting state during render" pattern — no effect needed for the reset).
  if (prevAvatar !== avatarUrl) {
    setPrevAvatar(avatarUrl);
    setDownloadUrl(null);
  }

  useEffect(() => {
    if (!avatarUrl || !isFileId) return;
    let cancelled = false;
    api
      .get(`/api/files/${avatarUrl}/download`)
      .then((r) => {
        if (!cancelled) setDownloadUrl(((r.data as { downloadUrl?: string }).downloadUrl ?? null));
      })
      .catch(() => { if (!cancelled) setDownloadUrl(null); });
    return () => { cancelled = true; };
  }, [avatarUrl, isFileId]);

  if (!avatarUrl) return null;
  if (!isFileId) return avatarUrl;
  return downloadUrl;
}
