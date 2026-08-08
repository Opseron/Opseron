/**
 * BranchesMapRenderer — real Leaflet map showing branch/region/division locations.
 * Pins are color-coded by type with a custom SVG marker.
 */
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

interface Branch {
  id: string;
  name: string;
  branchType: "branch" | "region" | "division";
  region: string | null;
  branchCode: string | null;
  isActive: boolean;
  country?: string;
  lat?: number;
  lng?: number;
}

const TYPE_COLORS: Record<string, string> = {
  branch:   "var(--op-accent)",
  region:   "var(--op-badge-green)",
  division: "var(--op-badge-purple)" };

// Full country name → ISO-2 mapping for common names stored in DB
const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  "united states": "US", "united states of america": "US", "usa": "US",
  "canada": "CA", "mexico": "MX", "brazil": "BR", "argentina": "AR",
  "united kingdom": "GB", "uk": "GB", "great britain": "GB", "england": "GB",
  "france": "FR", "germany": "DE", "spain": "ES", "italy": "IT",
  "netherlands": "NL", "russia": "RU", "china": "CN", "japan": "JP",
  "india": "IN", "australia": "AU", "south africa": "ZA", "nigeria": "NG",
  "egypt": "EG", "morocco": "MA", "united arab emirates": "AE", "uae": "AE",
  "saudi arabia": "SA", "singapore": "SG", "turkey": "TR", "south korea": "KR",
  "korea": "KR", "israel": "IL", "pakistan": "PK", "bangladesh": "BD",
  "philippines": "PH", "indonesia": "ID", "thailand": "TH", "vietnam": "VN",
  "poland": "PL", "sweden": "SE", "norway": "NO", "switzerland": "CH" };

function toISO2(country: string | null | undefined): string {
  if (!country) return "";
  const trimmed = country.trim();
  // Already ISO-2
  if (trimmed.length === 2) return trimmed.toUpperCase();
  // Try full name lookup
  return COUNTRY_NAME_TO_ISO[trimmed.toLowerCase()] ?? trimmed.slice(0, 2).toUpperCase();
}

const CENTROIDS: Record<string, [number, number]> = {
  US:[37.09,-95.71], CA:[56.13,-106.35], MX:[23.63,-102.55], BR:[-14.24,-51.93],
  GB:[55.38,-3.44],  FR:[46.23,2.21],    DE:[51.17,10.45],   ES:[40.46,-3.75],
  IT:[41.87,12.57],  NL:[52.13,5.29],    RU:[61.52,105.32],  CN:[35.86,104.20],
  JP:[36.20,138.25], IN:[20.59,78.96],   AU:[-25.27,133.78], ZA:[-30.56,22.94],
  NG:[9.08,8.68],    EG:[26.82,30.80],   MA:[31.79,-7.09],   AE:[23.42,53.85],
  SA:[23.89,45.08],  SG:[1.35,103.82],   TR:[38.96,35.24],   IL:[31.05,34.85],
  PK:[30.38,69.35],  BD:[23.68,90.35],   PH:[12.88,121.77],  ID:[-0.79,113.92],
  TH:[15.87,100.99], VN:[14.06,108.28],  KR:[35.91,127.77],  AR:[-38.42,-63.62],
  PL:[51.92,19.15],  SE:[60.13,18.64],   NO:[60.47,8.47],    CH:[46.82,8.23] };

function FitBounds({ points }: { points: Array<{ lat: number; lng: number }> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) { map.setView([points[0].lat, points[0].lng], 6); return; }
    const lats = points.map(p => p.lat);
    const lngs = points.map(p => p.lng);
    map.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [32, 32], maxZoom: 8 }
    );
  }, [map, points]);
  return null;
}

export function BranchesMapRenderer({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");

  if (isLoading) return (
    <div style={{ width: "100%", height: "100%", borderRadius: 16, background: "var(--op-info-bg)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 28, height: 28, borderRadius: "50%", border: "3px solid var(--op-accent-lt)", borderTopColor: "var(--op-chart-1)", animation: "dash-spin 0.8s linear infinite" }} />
    </div>
  );

  if (error) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-danger)", fontSize: 12 }}>
      {t("failedToLoad", "Failed to load")}
    </div>
  );

  const branches: Branch[] = Array.isArray(data) ? data : [];

  const mappable = branches.map(b => {
    const iso = toISO2(b.country ?? b.region);
    const c = CENTROIDS[iso];
    const lat = b.lat ?? c?.[0];
    const lng = b.lng ?? c?.[1];
    if (lat == null || lng == null) return null;
    return { ...b, lat, lng };
  }).filter(Boolean) as Array<Branch & { lat: number; lng: number }>;

  if (!mappable.length) return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 8, color: "var(--op-gray-400)", textAlign: "center", padding: "1rem" }}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
      </svg>
      <span style={{ fontSize: 11 }}>{t("noBranchLocations", "No branch locations. Add Country in Settings → Branches.")}</span>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 6 }}>
      <div style={{ flex: 1, borderRadius: 16, overflow: "hidden", position: "relative" }}>
        <MapContainer
          center={[20, 0]}
          zoom={2}
          style={{ width: "100%", height: "100%" }}
          scrollWheelZoom={false}
          attributionControl={false}
          zoomControl={true}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://carto.com/">CARTO</a>'
          />
          <FitBounds points={mappable} />
          {mappable.map(b => {
            const color = TYPE_COLORS[b.branchType] ?? "var(--op-chart-1)";
            return (
              <CircleMarker
                key={b.id}
                center={[b.lat, b.lng]}
                radius={b.isActive ? 9 : 6}
                pathOptions={{
                  fillColor: color,
                  fillOpacity: b.isActive ? 0.85 : 0.4,
                  color: "#fff",
                  weight: 2 }}
              >
                <Tooltip direction="top" offset={[0, -10]} opacity={1}>
                  <div style={{ fontFamily: "Inter, sans-serif", fontSize: 12 }}>
                    <span style={{ fontWeight: 700 }}>{b.name}</span>
                    <span style={{ marginLeft: 8, color: "var(--op-gray-500)", textTransform: "capitalize" }}>{b.branchType}</span>
                    {b.branchCode && <span style={{ marginLeft: 6, color: "var(--op-gray-400)", fontFamily: "monospace" }}>{b.branchCode}</span>}
                    {!b.isActive && <span style={{ marginLeft: 6, color: "var(--op-danger)" }}>{t("inactive", "Inactive")}</span>}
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
          {t("location_other", "{{count}} locations", { count: mappable.length })}
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: 14, fontSize: 11, color: "var(--op-gray-500)", flexShrink: 0 }}>
        {Object.entries(TYPE_COLORS).map(([type, color]) => (
          <span key={type} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, display: "inline-block" }} />
            {type.charAt(0).toUpperCase() + type.slice(1)}
          </span>
        ))}
      </div>
    </div>
  );
}
