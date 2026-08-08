/**
 * MapRenderer — real interactive Leaflet map with bubble markers.
 * Shows tenant/customer distribution by country or lat/lng.
 */
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

interface MapPoint {
  id: string;
  label: string;
  value: number;
  lat?: number;
  lng?: number;
  color?: string;
}
interface MapData {
  points: MapPoint[];
  unit?: string;
  center?: [number, number];
  zoom?: number;
}

// Country centroids fallback
const CENTROIDS: Record<string, [number, number]> = {
  US:[37.09,-95.71], CA:[56.13,-106.35], MX:[23.63,-102.55], BR:[-14.24,-51.93],
  GB:[55.38,-3.44],  FR:[46.23,2.21],    DE:[51.17,10.45],   ES:[40.46,-3.75],
  IT:[41.87,12.57],  NL:[52.13,5.29],    RU:[61.52,105.32],  CN:[35.86,104.20],
  JP:[36.20,138.25], IN:[20.59,78.96],   AU:[-25.27,133.78], ZA:[-30.56,22.94],
  NG:[9.08,8.68],    EG:[26.82,30.80],   AE:[23.42,53.85],   SA:[23.89,45.08],
  SG:[1.35,103.82],  TR:[38.96,35.24],   KR:[35.91,127.77],  AR:[-38.42,-63.62],
  PL:[51.92,19.15],  SE:[60.13,18.64],   NO:[60.47,8.47],    CH:[46.82,8.23],
  MA:[31.79,-7.09],  IL:[31.05,34.85],   PK:[30.38,69.35],   BD:[23.68,90.35],
  PH:[12.88,121.77], ID:[-0.79,113.92],  TH:[15.87,100.99],  VN:[14.06,108.28] };

// Soft bento palette for bubbles
const BUBBLE_COLORS = ["var(--op-chart-1)","var(--op-success)","var(--op-chart-2)","var(--op-info)","var(--op-chart-3)","var(--op-chart-7)","var(--op-warning)","var(--op-chart-6)"];

function FitBounds({ points }: { points: Array<{ lat: number; lng: number }> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 5);
      return;
    }
    const lats = points.map(p => p.lat);
    const lngs = points.map(p => p.lng);
    map.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [32, 32], maxZoom: 8 }
    );
  }, [map, points]);
  return null;
}

export function MapRenderer({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as MapData | undefined;
  const unit = d?.unit ?? "";
  const { t } = useTranslation("widgets");

  if (isLoading) return (
    <div style={{ width: "100%", height: "100%", borderRadius: 16, background: "var(--op-info-bg)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 28, height: 28, borderRadius: "50%", border: "3px solid var(--op-accent-lt)", borderTopColor: "var(--op-chart-1)", animation: "dash-spin 0.8s linear infinite" }} />
    </div>
  );

  const resolved = (Array.isArray(d?.points) ? d.points : []).map((p, i) => {
    const c = CENTROIDS[(p.id ?? "").toUpperCase()];
    const lat = p.lat ?? c?.[0];
    const lng = p.lng ?? c?.[1];
    if (lat == null || lng == null) return null;
    return { ...p, lat, lng, color: p.color ?? BUBBLE_COLORS[i % BUBBLE_COLORS.length] };
  }).filter(Boolean) as Array<MapPoint & { lat: number; lng: number; color: string }>;

  if (!resolved.length) return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 8, color: "var(--op-gray-400)" }}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
      </svg>
      <span style={{ fontSize: 12 }}>{t("noLocationData", "No location data")}</span>
    </div>
  );

  const maxVal = Math.max(...resolved.map(p => p.value), 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 6 }}>
      <div style={{ flex: 1, borderRadius: 16, overflow: "hidden", position: "relative" }}>
        <MapContainer
          center={d?.center ?? [20, 0]}
          zoom={d?.zoom ?? 2}
          style={{ width: "100%", height: "100%" }}
          scrollWheelZoom={false}
          attributionControl={false}
          zoomControl={true}
        >
          {/* Soft light tile — CartoDB Positron, no labels clutter */}
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://carto.com/">CARTO</a>'
          />
          <FitBounds points={resolved} />
          {resolved.map((p) => {
            const r = 8 + (p.value / maxVal) * 20;
            return (
              <CircleMarker
                key={p.id}
                center={[p.lat, p.lng]}
                radius={r}
                pathOptions={{
                  fillColor: p.color,
                  fillOpacity: 0.82,
                  color: "#fff",
                  weight: 2 }}
              >
                <Tooltip direction="top" offset={[0, -r]} opacity={1}>
                  <div style={{ fontFamily: "Inter, sans-serif", fontSize: 12, fontWeight: 600 }}>
                    {p.label}
                    <span style={{ marginLeft: 8, fontWeight: 400, color: "var(--op-gray-500)" }}>
                      {p.value.toLocaleString()}{unit ? ` ${unit}` : ""}
                    </span>
                  </div>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>

        {/* Count badge */}
        <div style={{
          position: "absolute", top: 8, right: 8, zIndex: 1000,
          background: "rgba(255,255,255,0.92)", backdropFilter: "blur(4px)",
          border: "1px solid rgba(0,0,0,0.08)",
          borderRadius: 999, padding: "3px 10px",
          fontSize: 11, fontWeight: 700, color: "var(--op-brand-dk)",
          boxShadow: "0 1px 4px rgba(0,0,0,0.08)" }}>
          {t("region_other", "{{count}} regions", { count: resolved.length })}
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10, color: "var(--op-gray-400)", flexShrink: 0 }}>
        <span>{t("map.low", "Low")}</span>
        <div style={{ flex: 1, height: 4, borderRadius: 999, background: `linear-gradient(to right, ${BUBBLE_COLORS[0]}, ${BUBBLE_COLORS[2]})` }} />
        <span>{t("map.high", "High")}</span>
      </div>
    </div>
  );
}
