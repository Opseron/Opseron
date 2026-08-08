import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface PlatformEvent {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  publishedBy: string;
  occurredAt: string;
  sequenceNumber: number;
  payload: Record<string, unknown>;
}

interface EventsResponse {
  events: PlatformEvent[];
  nextCursor: string | null;
}

interface Webhook {
  id: string;
  targetUrl: string;
}

async function fetchEvents(params: {
  eventType?: string;
  aggregateType?: string;
  cursor?: string;
  limit?: number;
}): Promise<EventsResponse> {
  const p = new URLSearchParams();
  if (params.eventType) p.set("eventType", params.eventType);
  if (params.aggregateType) p.set("aggregateType", params.aggregateType);
  if (params.cursor) p.set("cursor", params.cursor);
  p.set("limit", String(params.limit ?? 50));
  return customFetch<EventsResponse>(`/api/developer/events?${p.toString()}`);
}

async function fetchWebhooks(): Promise<Webhook[]> {
  return customFetch<Webhook[]>("/api/developer/webhooks");
}

export default function EventStream() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ eventType: "", aggregateType: "" });
  const [applied, setApplied] = useState({ eventType: "", aggregateType: "" });
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [allEvents, setAllEvents] = useState<PlatformEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [replayModal, setReplayModal] = useState<{ open: boolean; event: PlatformEvent | null }>({ open: false, event: null });
  const [selectedWebhookId, setSelectedWebhookId] = useState("");
  const [replayResult, setReplayResult] = useState<{ success: boolean; message: string } | null>(null);

  const { isLoading, isFetching } = useQuery({
    queryKey: ["platform-events", applied, cursor],
    queryFn: async () => {
      const data = await fetchEvents({ ...applied, cursor });
      if (cursor) {
        setAllEvents(prev => [...prev, ...data.events]);
      } else {
        setAllEvents(data.events);
      }
      setNextCursor(data.nextCursor);
      return data;
    },
    refetchInterval: 5000,
    staleTime: 0,
  });

  const { data: webhooksData } = useQuery({
    queryKey: ["webhooks-for-replay"],
    queryFn: fetchWebhooks,
    enabled: replayModal.open,
  });

  const replayMutation = useMutation({
    mutationFn: async ({ webhookId, eventId }: { webhookId: string; eventId: string }) => {
      return customFetch<unknown>(`/api/developer/webhooks/${webhookId}/replay-from-event/${eventId}`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      setReplayResult({ success: true, message: "Event replayed successfully to webhook." });
      setReplayModal({ open: false, event: null });
      setSelectedWebhookId("");
    },
    onError: (err: Error) => {
      setReplayResult({ success: false, message: err.message });
      setReplayModal({ open: false, event: null });
    },
  });

  function applyFilters() {
    setCursor(undefined);
    setAllEvents([]);
    setApplied({ ...filters });
  }

  function clearFilters() {
    setFilters({ eventType: "", aggregateType: "" });
    setCursor(undefined);
    setAllEvents([]);
    setApplied({ eventType: "", aggregateType: "" });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.eventStream")}</h1>
          <p className="op-page-subtitle">Live feed of platform events with replay capability. Auto-refreshes every 5 seconds.</p>
        </div>
        <div className="op-header-actions">
          {isFetching && !isLoading && (
            <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", display: "flex", alignItems: "center", gap: "var(--op-space-1)" }}>
              <span className="op-spinner op-spinner--md" style={{ width: 12, height: 12 }} /> Refreshing…
            </span>
          )}
        </div>
      </div>

      {replayResult && (
        <div className={`op-alert ${replayResult.success ? "op-alert--success" : "op-alert--danger"}`} style={{ marginBottom: "var(--op-space-4)" }}>
          <span>{replayResult.message}</span>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto" }} onClick={() => setReplayResult(null)}>Dismiss</button>
        </div>
      )}

      {/* Filters */}
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div style={{ display: "flex", gap: "var(--op-space-3)", flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="op-form-group" style={{ flex: "1 1 180px", marginBottom: 0 }}>
            <label className="op-form-label">Event Type</label>
            <input
              className="op-input"
              placeholder="e.g. lead_status_changed"
              value={filters.eventType}
              onChange={e => setFilters(f => ({ ...f, eventType: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && applyFilters()}
            />
          </div>
          <div className="op-form-group" style={{ flex: "1 1 180px", marginBottom: 0 }}>
            <label className="op-form-label">Aggregate Type</label>
            <input
              className="op-input"
              placeholder="e.g. lead"
              value={filters.aggregateType}
              onChange={e => setFilters(f => ({ ...f, aggregateType: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && applyFilters()}
            />
          </div>
          <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={applyFilters}>Filter</button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={clearFilters}>Clear</button>
          </div>
        </div>
      </div>

      {/* Events Table */}
      <div className="op-section-card" style={{ overflow: "hidden" }}>
        {isLoading ? (
          <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
            <div className="op-spinner op-spinner--md" style={{ margin: "0 auto" }} />
          </div>
        ) : allEvents.length === 0 ? (
          <div style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>
            No events found. Events will appear here as services publish them.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="op-table">
              <thead>
                <tr>
                  <th style={{ width: "80px" }}>#</th>
                  <th>Event Type</th>
                  <th>Aggregate</th>
                  <th>Aggregate ID</th>
                  <th>Published By</th>
                  <th>Occurred At</th>
                  <th style={{ width: "100px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {allEvents.map(evt => (
                  <tr key={evt.id}>
                    <td style={{ fontFamily: "monospace", fontSize: "0.75rem", color: "var(--op-muted)" }}>
                      {evt.sequenceNumber}
                    </td>
                    <td>
                      <span className="op-badge op-badge--neutral" style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                        {evt.eventType}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: "0.875rem" }}>{evt.aggregateType}</span>
                    </td>
                    <td>
                      <span style={{ fontFamily: "monospace", fontSize: "0.75rem", color: "var(--op-muted)" }}>
                        {evt.aggregateId.slice(0, 8)}…
                      </span>
                    </td>
                    <td>
                      <span className="op-badge op-badge--info" style={{ fontSize: "0.75rem" }}>{evt.publishedBy}</span>
                    </td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-muted)", whiteSpace: "nowrap" }}>
                      {new Date(evt.occurredAt).toLocaleString()}
                    </td>
                    <td>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        onClick={() => { setReplayModal({ open: true, event: evt }); setSelectedWebhookId(""); }}
                      >
                        Replay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Load More */}
        {nextCursor && !isLoading && (
          <div style={{ padding: "var(--op-space-4)", textAlign: "center", borderTop: "1px solid var(--op-border)" }}>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              disabled={isFetching}
              onClick={() => setCursor(nextCursor)}
            >
              {isFetching ? "Loading…" : "Load More"}
            </button>
          </div>
        )}
      </div>

      {/* Replay Modal */}
      {replayModal.open && replayModal.event && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={e => { if (e.target === e.currentTarget) setReplayModal({ open: false, event: null }); }}
        >
          <div style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-6)", width: "min(520px, 90vw)" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "var(--op-space-1)" }}>Replay Event</h2>
            <p style={{ fontSize: "0.875rem", color: "var(--op-muted)", marginBottom: "var(--op-space-4)" }}>
              Replay <code style={{ background: "var(--op-bg)", padding: "2px 6px", borderRadius: 4 }}>{replayModal.event.eventType}</code> to a webhook endpoint.
            </p>

            <div className="op-form-group">
              <label className="op-form-label">Select Webhook</label>
              <select
                className="op-input"
                value={selectedWebhookId}
                onChange={e => setSelectedWebhookId(e.target.value)}
              >
                <option value="">— Choose a webhook —</option>
                {(webhooksData ?? []).map((wh: Webhook) => (
                  <option key={wh.id} value={wh.id}>{wh.targetUrl}</option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", marginTop: "var(--op-space-4)" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setReplayModal({ open: false, event: null })}>Cancel</button>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                disabled={!selectedWebhookId || replayMutation.isPending}
                onClick={() => replayMutation.mutate({ webhookId: selectedWebhookId, eventId: replayModal.event!.id })}
              >
                {replayMutation.isPending ? "Replaying…" : "Replay"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
