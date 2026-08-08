import React, { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix default marker icons broken by bundlers
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png" });

interface Branch {
  id: string;
  name: string;
  slug: string;
  branchType: "branch" | "region" | "division";
  region: string | null;
  branchCode: string | null;
  isActive: boolean;
  parentBranchId: string | null;
  country?: string | null;
  lat?: number | null;
  lng?: number | null;
  children?: Branch[];
}

const TYPE_COLORS: Record<string, string> = {
  branch: "var(--op-accent)",
  region: "var(--op-badge-green)",
  division: "var(--op-badge-purple)" };

// Country centroids fallback
const COUNTRY_CENTROIDS: Record<string, [number, number]> = {
  US: [37.09, -95.71], CA: [56.13, -106.35], MX: [23.63, -102.55],
  BR: [-14.24, -51.93], AR: [-38.42, -63.62], GB: [55.38, -3.44],
  FR: [46.23, 2.21], DE: [51.17, 10.45], ES: [40.46, -3.75],
  IT: [41.87, 12.57], NL: [52.13, 5.29], BE: [50.50, 4.47],
  CH: [46.82, 8.23], SE: [60.13, 18.64], NO: [60.47, 8.47],
  DK: [56.26, 9.50], PL: [51.92, 19.15], RU: [61.52, 105.32],
  CN: [35.86, 104.20], JP: [36.20, 138.25], KR: [35.91, 127.77],
  IN: [20.59, 78.96], AU: [-25.27, 133.78], NZ: [-40.90, 174.89],
  ZA: [-30.56, 22.94], NG: [9.08, 8.68], EG: [26.82, 30.80],
  MA: [31.79, -7.09], AE: [23.42, 53.85], SA: [23.89, 45.08],
  SG: [1.35, 103.82], ID: [-0.79, 113.92], TR: [38.96, 35.24],
  IL: [31.05, 34.85], TN: [33.89, 9.54], DZ: [28.03, 1.66],
  QA: [25.35, 51.18], KW: [29.31, 47.48], JO: [30.59, 36.24],
  LB: [33.85, 35.86], OM: [21.51, 55.92], LY: [26.34, 17.23],
  YE: [15.55, 48.52], SN: [14.50, -14.45], GH: [7.95, -1.02],
  KE: [-0.02, 37.91], PT: [39.40, -8.22], AT: [47.52, 14.55],
  IE: [53.41, -8.24], GR: [39.07, 21.82], FI: [61.92, 25.75],
  HU: [47.16, 19.50], CZ: [49.82, 15.47], RO: [45.94, 24.97],
  HR: [45.10, 15.20], PK: [30.38, 69.35], PH: [12.88, 121.77],
  VN: [14.06, 108.28], CL: [-35.68, -71.54], CO: [4.57, -74.30],
  PE: [-9.19, -75.02], UY: [-32.52, -55.77] };

function makeIcon(color: string) {
  return L.divIcon({
    className: "",
    html: `<div style="
      width:22px;height:22px;border-radius:50% 50% 50% 0;
      background:${color};border:2px solid #fff;
      transform:rotate(-45deg);
      box-shadow:0 2px 6px rgba(0,0,0,0.3);
    "></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
    popupAnchor: [0, -24] });
}

function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length === 0) return;
    if (positions.length === 1) {
      map.setView(positions[0]!, 8);
    } else {
      map.fitBounds(L.latLngBounds(positions), { padding: [40, 40] });
    }
  }, [map, positions]);
  return null;
}

interface Props {
  branches: Branch[];
  onSelectBranch?: (branch: Branch) => void;
}

export function BranchesMapView({ branches, onSelectBranch }: Props) {
  const mappable = branches.filter(b => {
    if (b.lat != null && b.lng != null) return true;
    const code = (b.country ?? "").toUpperCase().trim();
    return !!COUNTRY_CENTROIDS[code];
  });

  function getLatLng(b: Branch): [number, number] | null {
    if (b.lat != null && b.lng != null) return [b.lat, b.lng];
    const code = (b.country ?? "").toUpperCase().trim();
    return COUNTRY_CENTROIDS[code] ?? null;
  }

  const positions = mappable.map(b => getLatLng(b)).filter(Boolean) as [number, number][];
  const center: [number, number] = positions.length > 0 ? positions[0]! : [20, 0];

  if (mappable.length === 0) {
    return (
      <div style={{
        padding: "1.5rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.8125rem",
        background: "var(--op-bg)", borderRadius: 8, border: "1px dashed var(--op-border-strong)" }}>
        No branches with location data yet. Select a <strong>Country</strong> and <strong>City</strong> when creating a branch to see it on the map.
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <div style={{ borderRadius: 10, overflow: "hidden", border: "1px solid var(--op-border)", height: 400 }}>
        <MapContainer center={center} zoom={3} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds positions={positions} />
          {mappable.map(b => {
            const pos = getLatLng(b);
            if (!pos) return null;
            const color = TYPE_COLORS[b.branchType] ?? "var(--op-accent)";
            return (
              <Marker key={b.id} position={pos} icon={makeIcon(color)}
                eventHandlers={{ click: () => onSelectBranch?.(b) }}>
                <Popup>
                  <div style={{ minWidth: 140 }}>
                    <strong style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>{b.name}</strong>
                    <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>
                      {b.branchType}{b.branchCode ? ` · ${b.branchCode}` : ""}
                    </div>
                    {b.country && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{b.country}</div>}
                    <button
                      onClick={() => onSelectBranch?.(b)}
                      style={{ marginTop: 6, padding: "2px 8px", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 4, fontSize: "0.75rem", cursor: "pointer" }}>
                      Edit
                    </button>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      {/* Legend */}
      <div style={{ marginTop: 8, display: "flex", gap: 12, fontSize: "0.75rem", color: "var(--op-muted)" }}>
        {Object.entries(TYPE_COLORS).map(([type, color]) => (
          <span key={type} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: color, display: "inline-block" }} />
            {type}
          </span>
        ))}
        <span style={{ marginLeft: "auto" }}>{mappable.length} location{mappable.length !== 1 ? "s" : ""}</span>
      </div>

      {branches.length > mappable.length && (
        <div style={{ marginTop: 4, fontSize: "0.75rem", color: "var(--op-muted)" }}>
          {branches.length - mappable.length} branch{branches.length - mappable.length !== 1 ? "es" : ""} not shown — select a Country and City to place them on the map.
        </div>
      )}
    </div>
  );
}
