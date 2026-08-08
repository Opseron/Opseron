import React, { useEffect, useState } from "react";
import { useOnlineStatus } from "../hooks/useOfflineCache";
import { useOfflineQueue } from "../hooks/useOfflineQueue";

type BannerState = "offline" | "syncing" | "synced" | "hidden";

/**
 * OfflineBanner
 *
 * - Offline: red/orange banner "You are offline. Actions will sync when connection is restored."
 * - Syncing: blue banner "Syncing X queued actions..."
 * - Synced: green banner "All changes synced" (auto-hides after 3s)
 * - Hidden: nothing rendered
 */
export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  const [bannerState, setBannerState] = useState<BannerState>("hidden");
  const [prevQueueLength, setPrevQueueLength] = useState(0);

  const { queueLength } = useOfflineQueue({
    onSyncComplete: () => {
      setBannerState("synced");
    } });

  useEffect(() => {
    if (!isOnline) {
      const id = setTimeout(() => setBannerState("offline"), 0);
      return () => clearTimeout(id);
    }

    // Just came back online
    if (queueLength > 0) {
      const id = setTimeout(() => { setBannerState("syncing"); setPrevQueueLength(queueLength); }, 0);
      return () => clearTimeout(id);
    } else if (bannerState === "syncing" || prevQueueLength > 0) {
      const id = setTimeout(() => setBannerState("synced"), 0);
      return () => clearTimeout(id);
    } else if (bannerState === "offline") {
      // Was offline, now online with no queue
      const id = setTimeout(() => setBannerState("hidden"), 0);
      return () => clearTimeout(id);
    }
  }, [isOnline, queueLength]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-hide "synced" banner after 3 seconds
  useEffect(() => {
    if (bannerState !== "synced") return;
    const timer = setTimeout(() => {
      setBannerState("hidden");
      setPrevQueueLength(0);
    }, 3000);
    return () => clearTimeout(timer);
  }, [bannerState]);

  if (bannerState === "hidden") return null;

  const styles = getBannerStyles(bannerState);

  return (
    <div
      role="alert"
      aria-live="polite"
      style={{
        position: "fixed",
        top: "84px",
        left: 0,
        right: 0,
        zIndex: 250,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.5rem",
        padding: "0.5rem 1rem",
        fontSize: "0.8125rem",
        fontWeight: 600,
        boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
        ...styles }}
    >
      <BannerIcon state={bannerState} />
      <span>{getBannerMessage(bannerState, queueLength)}</span>
    </div>
  );
}

function getBannerStyles(state: BannerState): React.CSSProperties {
  switch (state) {
    case "offline":  return { background: "var(--op-warning)", color: "#fff" };
    case "syncing":  return { background: "var(--op-badge-blue)", color: "#fff" };
    case "synced":   return { background: "var(--op-badge-green)", color: "#fff" };
    default:         return {};
  }
}

function getBannerMessage(state: BannerState, queueLength: number): string {
  switch (state) {
    case "offline":  return "You are offline. Actions will sync when connection is restored.";
    case "syncing":  return `Syncing ${queueLength} queued action${queueLength !== 1 ? "s" : ""}...`;
    case "synced":   return "All changes synced";
    default:         return "";
  }
}

function BannerIcon({ state }: { state: BannerState }) {
  if (state === "offline") {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3v4m0 2v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
    );
  }
  if (state === "syncing") {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ animation: "spin 1s linear infinite" }}>
        <path d="M14 8A6 6 0 1 1 8 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </svg>
    );
  }
  if (state === "synced") {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    );
  }
  return null;
}
