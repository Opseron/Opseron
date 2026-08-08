import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";

interface TimelineEvent {
  type: string;
  date: string;
  description: string;
  quantity?: string;
  status?: string;
  goodsReceiptId?: string;
  orderId?: string;
}

interface TraceResult {
  timeline: TimelineEvent[];
  lot?: Record<string, unknown>;
  serialNumber?: Record<string, unknown>;
}

function TraceabilityTimeline({ events }: { events: TimelineEvent[] }) {
  return (
    <div className="relative ml-4">
      {events.map((event, idx) => (
        <div key={idx} className="flex gap-4 mb-6 relative">
          <div className="flex flex-col items-center">
            <div className="w-3 h-3 rounded-full bg-blue-500 mt-1 z-10" />
            {idx < events.length - 1 && (
              <div className="w-0.5 bg-gray-200 flex-1 mt-1" />
            )}
          </div>
          <div className="flex-1 pb-2">
            <p className="text-sm font-medium text-gray-900">{event.description}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {new Date(event.date).toLocaleString()}
            </p>
            {event.status && (
              <span className="inline-block mt-1 px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-700">
                {event.status}
              </span>
            )}
            {event.quantity && (
              <p className="text-xs text-gray-600 mt-1">Qty: {event.quantity}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Traceability() {
  const { t: _t } = useTranslation();
  const [searchType, setSearchType] = useState<"lot" | "serial">("lot");
  const [searchValue, setSearchValue] = useState("");
  const [submitted, setSubmitted] = useState("");

  const { data, isLoading, error } = useQuery<TraceResult>({
    queryKey: ["trace", searchType, submitted],
    queryFn: async () => {
      if (!submitted) return null as unknown as TraceResult;
      const path =
        searchType === "lot"
          ? `/api/procurement/lots/${encodeURIComponent(submitted)}/trace`
          : `/api/procurement/serial-numbers/${encodeURIComponent(submitted)}/trace`;
      const data = await customFetch(path);
      return data as Promise<TraceResult>;
    },
    enabled: !!submitted,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(searchValue.trim());
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Traceability</h1>
          <p className="op-page-subtitle">Track lot numbers and serial numbers through the supply chain</p>
        </div>
      </div>

      <form onSubmit={handleSearch} className="op-section-card" style={{ marginBottom: "1.5rem" }}>
        <div className="op-form-grid op-grid--3" style={{ gridTemplateColumns: "auto 1fr auto" }}>
          <div className="op-form-field">
            <label className="op-form-field__label">Search By</label>
            <select
              className="op-select"
              value={searchType}
              onChange={(e) => setSearchType(e.target.value as "lot" | "serial")}
            >
              <option value="lot">Lot Number</option>
              <option value="serial">Serial Number</option>
            </select>
          </div>
          <div className="op-form-field" style={{ flex: 1 }}>
            <label className="op-form-field__label">
              {searchType === "lot" ? "Lot Number" : "Serial Number"}
            </label>
            <input
              type="text"
              className="op-input"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder={searchType === "lot" ? "Enter lot number…" : "Enter serial number…"}
            />
          </div>
          <div className="op-form-field" style={{ alignSelf: "flex-end" }}>
            <button type="submit" className="op-btn op-btn--primary">Trace</button>
          </div>
        </div>
      </form>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {error && (
        <div className="op-alert op-alert--danger">
          <p style={{ fontSize: "0.875rem" }}>
            No record found for &ldquo;{submitted}&rdquo;.
          </p>
        </div>
      )}

      {data && (
        <div>
          <div className="op-section-card" style={{ padding: "1.25rem", marginBottom: "1.5rem" }}>
            <h2 className="op-section__title" style={{ marginBottom: "0.75rem" }}>
              {searchType === "lot" ? "Lot Details" : "Serial Number Details"}
            </h2>
            {data.lot && (
              <dl className="op-detail-grid" style={{ fontSize: "0.875rem" }}>
                <div className="detail-field"><dt className="op-detail-grid__label">Lot Number</dt><dd className="op-detail-grid__value">{String(data.lot.lotNumber ?? "")}</dd></div>
                <div className="detail-field"><dt className="op-detail-grid__label">Quantity</dt><dd className="op-detail-grid__value">{String(data.lot.quantity ?? "")}</dd></div>
                <div className="detail-field"><dt className="op-detail-grid__label">Remaining</dt><dd className="op-detail-grid__value">{String(data.lot.remainingQuantity ?? "")}</dd></div>
                {!!data.lot.expiryDate && (
                  <div className="detail-field"><dt className="op-detail-grid__label">Expiry</dt><dd className="op-detail-grid__value">{new Date(data.lot.expiryDate as string).toLocaleDateString()}</dd></div>
                )}
              </dl>
            )}
            {data.serialNumber && (
              <dl className="op-detail-grid" style={{ fontSize: "0.875rem" }}>
                <div className="detail-field"><dt className="op-detail-grid__label">Serial Number</dt><dd className="op-detail-grid__value">{String(data.serialNumber.serialNumber ?? "")}</dd></div>
                <div className="detail-field"><dt className="op-detail-grid__label">Status</dt>              <dd className="op-detail-grid__value"><span className="op-badge op-badge--info">{String(data.serialNumber.status ?? "")}</span></dd></div>
              </dl>
            )}
          </div>

          <div className="op-section__header">
            <h2 className="op-section__title">Timeline</h2>
          </div>
          <div className="op-section-card" style={{ padding: "1.25rem" }}>
            {data.timeline.length > 0 ? (
              <TraceabilityTimeline events={data.timeline} />
            ) : (
              <div className="op-empty-state" style={{ padding: "2rem" }}>No timeline events found.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

