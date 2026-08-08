import React, { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { BranchesMapView } from "../../components/BranchesMapView";

// Country list with ISO codes and centroids for auto-populating lat/lng
const COUNTRIES: { code: string; name: string; lat: number; lng: number }[] = [
  { code: "DZ", name: "Algeria", lat: 28.03, lng: 1.66 },
  { code: "AR", name: "Argentina", lat: -38.42, lng: -63.62 },
  { code: "AU", name: "Australia", lat: -25.27, lng: 133.78 },
  { code: "AT", name: "Austria", lat: 47.52, lng: 14.55 },
  { code: "BE", name: "Belgium", lat: 50.50, lng: 4.47 },
  { code: "BR", name: "Brazil", lat: -14.24, lng: -51.93 },
  { code: "CA", name: "Canada", lat: 56.13, lng: -106.35 },
  { code: "CL", name: "Chile", lat: -35.68, lng: -71.54 },
  { code: "CN", name: "China", lat: 35.86, lng: 104.20 },
  { code: "CO", name: "Colombia", lat: 4.57, lng: -74.30 },
  { code: "HR", name: "Croatia", lat: 45.10, lng: 15.20 },
  { code: "CZ", name: "Czech Republic", lat: 49.82, lng: 15.47 },
  { code: "DK", name: "Denmark", lat: 56.26, lng: 9.50 },
  { code: "EG", name: "Egypt", lat: 26.82, lng: 30.80 },
  { code: "FI", name: "Finland", lat: 61.92, lng: 25.75 },
  { code: "FR", name: "France", lat: 46.23, lng: 2.21 },
  { code: "DE", name: "Germany", lat: 51.17, lng: 10.45 },
  { code: "GH", name: "Ghana", lat: 7.95, lng: -1.02 },
  { code: "GR", name: "Greece", lat: 39.07, lng: 21.82 },
  { code: "HU", name: "Hungary", lat: 47.16, lng: 19.50 },
  { code: "IN", name: "India", lat: 20.59, lng: 78.96 },
  { code: "ID", name: "Indonesia", lat: -0.79, lng: 113.92 },
  { code: "IE", name: "Ireland", lat: 53.41, lng: -8.24 },
  { code: "IL", name: "Israel", lat: 31.05, lng: 34.85 },
  { code: "IT", name: "Italy", lat: 41.87, lng: 12.57 },
  { code: "JP", name: "Japan", lat: 36.20, lng: 138.25 },
  { code: "JO", name: "Jordan", lat: 30.59, lng: 36.24 },
  { code: "KE", name: "Kenya", lat: -0.02, lng: 37.91 },
  { code: "KR", name: "South Korea", lat: 35.91, lng: 127.77 },
  { code: "KW", name: "Kuwait", lat: 29.31, lng: 47.48 },
  { code: "LB", name: "Lebanon", lat: 33.85, lng: 35.86 },
  { code: "LY", name: "Libya", lat: 26.34, lng: 17.23 },
  { code: "MA", name: "Morocco", lat: 31.79, lng: -7.09 },
  { code: "MX", name: "Mexico", lat: 23.63, lng: -102.55 },
  { code: "NL", name: "Netherlands", lat: 52.13, lng: 5.29 },
  { code: "NZ", name: "New Zealand", lat: -40.90, lng: 174.89 },
  { code: "NG", name: "Nigeria", lat: 9.08, lng: 8.68 },
  { code: "NO", name: "Norway", lat: 60.47, lng: 8.47 },
  { code: "OM", name: "Oman", lat: 21.51, lng: 55.92 },
  { code: "PK", name: "Pakistan", lat: 30.38, lng: 69.35 },
  { code: "PE", name: "Peru", lat: -9.19, lng: -75.02 },
  { code: "PH", name: "Philippines", lat: 12.88, lng: 121.77 },
  { code: "PL", name: "Poland", lat: 51.92, lng: 19.15 },
  { code: "PT", name: "Portugal", lat: 39.40, lng: -8.22 },
  { code: "QA", name: "Qatar", lat: 25.35, lng: 51.18 },
  { code: "RO", name: "Romania", lat: 45.94, lng: 24.97 },
  { code: "RU", name: "Russia", lat: 61.52, lng: 105.32 },
  { code: "SA", name: "Saudi Arabia", lat: 23.89, lng: 45.08 },
  { code: "SN", name: "Senegal", lat: 14.50, lng: -14.45 },
  { code: "SG", name: "Singapore", lat: 1.35, lng: 103.82 },
  { code: "ZA", name: "South Africa", lat: -30.56, lng: 22.94 },
  { code: "ES", name: "Spain", lat: 40.46, lng: -3.75 },
  { code: "SE", name: "Sweden", lat: 60.13, lng: 18.64 },
  { code: "CH", name: "Switzerland", lat: 46.82, lng: 8.23 },
  { code: "TN", name: "Tunisia", lat: 33.89, lng: 9.54 },
  { code: "TR", name: "Turkey", lat: 38.96, lng: 35.24 },
  { code: "AE", name: "UAE", lat: 23.42, lng: 53.85 },
  { code: "GB", name: "United Kingdom", lat: 55.38, lng: -3.44 },
  { code: "US", name: "United States", lat: 37.09, lng: -95.71 },
  { code: "UY", name: "Uruguay", lat: -32.52, lng: -55.77 },
  { code: "VN", name: "Vietnam", lat: 14.06, lng: 108.28 },
  { code: "YE", name: "Yemen", lat: 15.55, lng: 48.52 },
];

// Major cities per country code
const CITIES: Record<string, { name: string; lat: number; lng: number }[]> = {
  US: [{ name: "New York", lat: 40.71, lng: -74.01 }, { name: "Los Angeles", lat: 34.05, lng: -118.24 }, { name: "Chicago", lat: 41.88, lng: -87.63 }, { name: "Houston", lat: 29.76, lng: -95.37 }, { name: "Phoenix", lat: 33.45, lng: -112.07 }, { name: "San Francisco", lat: 37.77, lng: -122.42 }],
  GB: [{ name: "London", lat: 51.51, lng: -0.13 }, { name: "Manchester", lat: 53.48, lng: -2.24 }, { name: "Birmingham", lat: 52.49, lng: -1.90 }, { name: "Edinburgh", lat: 55.95, lng: -3.19 }],
  FR: [{ name: "Paris", lat: 48.86, lng: 2.35 }, { name: "Lyon", lat: 45.75, lng: 4.83 }, { name: "Marseille", lat: 43.30, lng: 5.37 }, { name: "Toulouse", lat: 43.60, lng: 1.44 }],
  DE: [{ name: "Berlin", lat: 52.52, lng: 13.40 }, { name: "Munich", lat: 48.14, lng: 11.58 }, { name: "Hamburg", lat: 53.55, lng: 9.99 }, { name: "Frankfurt", lat: 50.11, lng: 8.68 }],
  MA: [{ name: "Casablanca", lat: 33.59, lng: -7.62 }, { name: "Rabat", lat: 34.02, lng: -6.84 }, { name: "Marrakech", lat: 31.63, lng: -8.01 }, { name: "Fes", lat: 34.04, lng: -5.00 }, { name: "Tangier", lat: 35.78, lng: -5.80 }, { name: "Agadir", lat: 30.43, lng: -9.60 }],
  AE: [{ name: "Dubai", lat: 25.20, lng: 55.27 }, { name: "Abu Dhabi", lat: 24.47, lng: 54.37 }, { name: "Sharjah", lat: 25.34, lng: 55.39 }],
  SA: [{ name: "Riyadh", lat: 24.69, lng: 46.72 }, { name: "Jeddah", lat: 21.49, lng: 39.19 }, { name: "Mecca", lat: 21.39, lng: 39.86 }, { name: "Medina", lat: 24.47, lng: 39.61 }],
  EG: [{ name: "Cairo", lat: 30.04, lng: 31.24 }, { name: "Alexandria", lat: 31.20, lng: 29.92 }, { name: "Giza", lat: 30.01, lng: 31.21 }],
  IN: [{ name: "Mumbai", lat: 19.08, lng: 72.88 }, { name: "Delhi", lat: 28.61, lng: 77.21 }, { name: "Bangalore", lat: 12.97, lng: 77.59 }, { name: "Chennai", lat: 13.08, lng: 80.27 }, { name: "Hyderabad", lat: 17.39, lng: 78.49 }],
  CN: [{ name: "Beijing", lat: 39.91, lng: 116.39 }, { name: "Shanghai", lat: 31.23, lng: 121.47 }, { name: "Guangzhou", lat: 23.13, lng: 113.26 }, { name: "Shenzhen", lat: 22.54, lng: 114.06 }],
  JP: [{ name: "Tokyo", lat: 35.69, lng: 139.69 }, { name: "Osaka", lat: 34.69, lng: 135.50 }, { name: "Kyoto", lat: 35.01, lng: 135.77 }, { name: "Yokohama", lat: 35.44, lng: 139.64 }],
  BR: [{ name: "São Paulo", lat: -23.55, lng: -46.63 }, { name: "Rio de Janeiro", lat: -22.91, lng: -43.17 }, { name: "Brasília", lat: -15.78, lng: -47.93 }],
  CA: [{ name: "Toronto", lat: 43.65, lng: -79.38 }, { name: "Vancouver", lat: 49.25, lng: -123.12 }, { name: "Montreal", lat: 45.50, lng: -73.57 }, { name: "Calgary", lat: 51.05, lng: -114.07 }],
  AU: [{ name: "Sydney", lat: -33.87, lng: 151.21 }, { name: "Melbourne", lat: -37.81, lng: 144.96 }, { name: "Brisbane", lat: -27.47, lng: 153.02 }, { name: "Perth", lat: -31.95, lng: 115.86 }],
  SG: [{ name: "Singapore", lat: 1.35, lng: 103.82 }],
  ZA: [{ name: "Johannesburg", lat: -26.20, lng: 28.04 }, { name: "Cape Town", lat: -33.93, lng: 18.42 }, { name: "Durban", lat: -29.86, lng: 31.02 }],
  NG: [{ name: "Lagos", lat: 6.52, lng: 3.38 }, { name: "Abuja", lat: 9.07, lng: 7.40 }, { name: "Kano", lat: 12.00, lng: 8.52 }],
  TR: [{ name: "Istanbul", lat: 41.01, lng: 28.95 }, { name: "Ankara", lat: 39.93, lng: 32.86 }, { name: "Izmir", lat: 38.42, lng: 27.14 }],
  ES: [{ name: "Madrid", lat: 40.42, lng: -3.70 }, { name: "Barcelona", lat: 41.39, lng: 2.15 }, { name: "Valencia", lat: 39.47, lng: -0.38 }],
  IT: [{ name: "Rome", lat: 41.90, lng: 12.50 }, { name: "Milan", lat: 45.46, lng: 9.19 }, { name: "Naples", lat: 40.85, lng: 14.27 }],
  NL: [{ name: "Amsterdam", lat: 52.37, lng: 4.90 }, { name: "Rotterdam", lat: 51.92, lng: 4.48 }, { name: "The Hague", lat: 52.08, lng: 4.31 }],
  PL: [{ name: "Warsaw", lat: 52.23, lng: 21.01 }, { name: "Krakow", lat: 50.06, lng: 19.94 }, { name: "Gdansk", lat: 54.35, lng: 18.65 }],
  RU: [{ name: "Moscow", lat: 55.75, lng: 37.62 }, { name: "Saint Petersburg", lat: 59.95, lng: 30.32 }, { name: "Novosibirsk", lat: 54.99, lng: 82.90 }],
  MX: [{ name: "Mexico City", lat: 19.43, lng: -99.13 }, { name: "Guadalajara", lat: 20.66, lng: -103.35 }, { name: "Monterrey", lat: 25.67, lng: -100.31 }],
  AR: [{ name: "Buenos Aires", lat: -34.61, lng: -58.38 }, { name: "Córdoba", lat: -31.42, lng: -64.19 }, { name: "Rosario", lat: -32.95, lng: -60.64 }],
  KR: [{ name: "Seoul", lat: 37.57, lng: 126.98 }, { name: "Busan", lat: 35.10, lng: 129.03 }, { name: "Incheon", lat: 37.46, lng: 126.71 }],
  TN: [{ name: "Tunis", lat: 36.82, lng: 10.17 }, { name: "Sfax", lat: 34.74, lng: 10.76 }, { name: "Sousse", lat: 35.83, lng: 10.64 }],
  DZ: [{ name: "Algiers", lat: 36.74, lng: 3.06 }, { name: "Oran", lat: 35.70, lng: -0.63 }, { name: "Constantine", lat: 36.37, lng: 6.61 }],
  QA: [{ name: "Doha", lat: 25.29, lng: 51.53 }],
  KW: [{ name: "Kuwait City", lat: 29.37, lng: 47.98 }],
  JO: [{ name: "Amman", lat: 31.96, lng: 35.95 }, { name: "Zarqa", lat: 32.07, lng: 36.09 }],
  LB: [{ name: "Beirut", lat: 33.89, lng: 35.50 }, { name: "Tripoli", lat: 34.44, lng: 35.85 }],
  IL: [{ name: "Tel Aviv", lat: 32.08, lng: 34.78 }, { name: "Jerusalem", lat: 31.77, lng: 35.22 }, { name: "Haifa", lat: 32.82, lng: 34.99 }],
  CH: [{ name: "Zurich", lat: 47.38, lng: 8.54 }, { name: "Geneva", lat: 46.20, lng: 6.14 }, { name: "Basel", lat: 47.56, lng: 7.59 }],
  SE: [{ name: "Stockholm", lat: 59.33, lng: 18.07 }, { name: "Gothenburg", lat: 57.71, lng: 11.97 }, { name: "Malmö", lat: 55.61, lng: 13.00 }],
  NO: [{ name: "Oslo", lat: 59.91, lng: 10.75 }, { name: "Bergen", lat: 60.39, lng: 5.32 }],
  DK: [{ name: "Copenhagen", lat: 55.68, lng: 12.57 }, { name: "Aarhus", lat: 56.16, lng: 10.21 }],
  PT: [{ name: "Lisbon", lat: 38.72, lng: -9.14 }, { name: "Porto", lat: 41.16, lng: -8.63 }],
  BE: [{ name: "Brussels", lat: 50.85, lng: 4.35 }, { name: "Antwerp", lat: 51.22, lng: 4.40 }, { name: "Ghent", lat: 51.05, lng: 3.72 }],
  AT: [{ name: "Vienna", lat: 48.21, lng: 16.37 }, { name: "Graz", lat: 47.07, lng: 15.44 }, { name: "Linz", lat: 48.31, lng: 14.29 }],
  IE: [{ name: "Dublin", lat: 53.33, lng: -6.25 }, { name: "Cork", lat: 51.90, lng: -8.47 }],
  GR: [{ name: "Athens", lat: 37.98, lng: 23.73 }, { name: "Thessaloniki", lat: 40.64, lng: 22.94 }],
  FI: [{ name: "Helsinki", lat: 60.17, lng: 24.94 }, { name: "Tampere", lat: 61.50, lng: 23.77 }],
  HU: [{ name: "Budapest", lat: 47.50, lng: 19.04 }, { name: "Debrecen", lat: 47.53, lng: 21.63 }],
  CZ: [{ name: "Prague", lat: 50.08, lng: 14.44 }, { name: "Brno", lat: 49.20, lng: 16.61 }],
  RO: [{ name: "Bucharest", lat: 44.43, lng: 26.10 }, { name: "Cluj-Napoca", lat: 46.77, lng: 23.59 }],
  PK: [{ name: "Karachi", lat: 24.86, lng: 67.01 }, { name: "Lahore", lat: 31.55, lng: 74.34 }, { name: "Islamabad", lat: 33.72, lng: 73.04 }],
  ID: [{ name: "Jakarta", lat: -6.21, lng: 106.85 }, { name: "Surabaya", lat: -7.25, lng: 112.75 }, { name: "Bandung", lat: -6.92, lng: 107.61 }],
  PH: [{ name: "Manila", lat: 14.60, lng: 120.98 }, { name: "Cebu", lat: 10.32, lng: 123.90 }, { name: "Davao", lat: 7.07, lng: 125.61 }],
  VN: [{ name: "Ho Chi Minh City", lat: 10.82, lng: 106.63 }, { name: "Hanoi", lat: 21.03, lng: 105.85 }, { name: "Da Nang", lat: 16.07, lng: 108.22 }],
  KE: [{ name: "Nairobi", lat: -1.29, lng: 36.82 }, { name: "Mombasa", lat: -4.05, lng: 39.67 }],
  GH: [{ name: "Accra", lat: 5.56, lng: -0.20 }, { name: "Kumasi", lat: 6.69, lng: -1.62 }],
  SN: [{ name: "Dakar", lat: 14.72, lng: -17.47 }, { name: "Thiès", lat: 14.79, lng: -16.93 }],
  LY: [{ name: "Tripoli", lat: 32.90, lng: 13.18 }, { name: "Benghazi", lat: 32.12, lng: 20.07 }],
  YE: [{ name: "Sanaa", lat: 15.35, lng: 44.21 }, { name: "Aden", lat: 12.78, lng: 45.04 }],
  OM: [{ name: "Muscat", lat: 23.61, lng: 58.59 }, { name: "Salalah", lat: 17.02, lng: 54.09 }],
  HR: [{ name: "Zagreb", lat: 45.81, lng: 15.98 }, { name: "Split", lat: 43.51, lng: 16.44 }],
  CL: [{ name: "Santiago", lat: -33.46, lng: -70.65 }, { name: "Valparaíso", lat: -33.05, lng: -71.62 }],
  CO: [{ name: "Bogotá", lat: 4.71, lng: -74.07 }, { name: "Medellín", lat: 6.25, lng: -75.56 }, { name: "Cali", lat: 3.44, lng: -76.52 }],
  PE: [{ name: "Lima", lat: -12.05, lng: -77.04 }, { name: "Arequipa", lat: -16.41, lng: -71.54 }],
  NZ: [{ name: "Auckland", lat: -36.87, lng: 174.77 }, { name: "Wellington", lat: -41.29, lng: 174.78 }, { name: "Christchurch", lat: -43.53, lng: 172.64 }] };

interface Branch {
  id: string;
  rootTenantId: string;
  parentBranchId: string | null;
  name: string;
  slug: string;
  branchType: "branch" | "region" | "division";
  region: string | null;
  branchCode: string | null;
  domainHint: string | null;
  isActive: boolean;
  country?: string | null;
  lat?: number | null;
  lng?: number | null;
  children?: Branch[];
}

const BRANCH_TYPES = ["branch", "region", "division"] as const;

const TYPE_COLORS: Record<string, { bg: string; color: string }> = {
  branch:   { bg: "var(--op-accent-lt)", color: "var(--op-accent)" },
  region:   { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  division: { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" } };

const emptyForm = { name: "", slug: "", branchType: "branch" as const, parentBranchId: "", region: "", branchCode: "", domainHint: "", country: "", city: "" };

function BranchNode({ branch, depth, onEdit, onDelete }: {
  branch: Branch; depth: number;
  onEdit: (b: Branch) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = (Array.isArray(branch.children) ? branch.children : []).length > 0;
  const tc = TYPE_COLORS[branch.branchType] ?? TYPE_COLORS.branch;

  return (
    <div style={{ marginLeft: depth > 0 ? "1.5rem" : 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0", borderBottom: "1px solid var(--op-bg)" }}>
        {hasChildren ? (
          <button onClick={() => setExpanded(e => !e)}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)", fontSize: "0.75rem", padding: "0 2px", flexShrink: 0 }}>
            {expanded ? "▼" : "▶"}
          </button>
        ) : <span style={{ width: "1rem", flexShrink: 0 }} />}

        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: "0.625rem", flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-text)" }}>{branch.name}</span>
          <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>/{branch.slug}</span>
          <span style={{ padding: "1px 7px", borderRadius: 10, fontSize: "0.6875rem", fontWeight: 600, background: tc.bg, color: tc.color }}>
            {branch.branchType}
          </span>
          {branch.region && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: "0.6875rem", color: "var(--op-muted)" }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="currentColor"/></svg>
              {branch.region}
            </span>
          )}
          {branch.branchCode && <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)", fontFamily: "monospace" }}>{branch.branchCode}</span>}
          {!branch.isActive && <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)", background: "var(--op-bg)", padding: "1px 6px", borderRadius: 10 }}>Inactive</span>}
        </div>

        <div style={{ display: "flex", gap: "0.375rem", flexShrink: 0 }}>
          <button onClick={() => onEdit(branch)}
            style={{ padding: "0.2rem 0.5rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, background: "#fff", fontSize: "0.75rem", cursor: "pointer", color: "var(--op-gray-700)" }}>
            Edit
          </button>
          <button onClick={() => onDelete(branch.id, branch.name)}
            style={{ padding: "0.2rem 0.5rem", border: "1px solid var(--op-badge-red)", borderRadius: 6, background: "transparent", fontSize: "0.75rem", cursor: "pointer", color: "var(--op-badge-red)" }}>
            Delete
          </button>
        </div>
      </div>

      {expanded && hasChildren && (
        <div style={{ borderLeft: "2px solid var(--op-border)", marginLeft: "0.75rem", paddingLeft: "0.5rem" }}>
          {(Array.isArray(branch.children) ? branch.children : []).map(child => (
            <BranchNode key={child.id} branch={child} depth={depth + 1} onEdit={onEdit} onDelete={onDelete} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function BranchesSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editBranch, setEditBranch] = useState<Branch | null>(null);
  const [activeTab, setActiveTab] = useState<"list" | "map">("list");
  const [form, setForm] = useState<{
    name: string; slug: string; branchType: "branch" | "region" | "division";
    parentBranchId: string; region: string; branchCode: string; domainHint: string;
    country: string; city: string;
  }>(emptyForm);

  const { data: branches = [], isLoading } = useQuery<Branch[]>({
    queryKey: ["tenant-branches"],
    queryFn: () => api.get("/api/auth/tenants/branches").then(r => Array.isArray(r.data) ? r.data : []) });

  const { data: tree = [] } = useQuery<Branch[]>({
    queryKey: ["tenant-branches-tree"],
    queryFn: () => api.get("/api/auth/tenants/branches/tree").then(r => Array.isArray(r.data) ? r.data : []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => {
      const country = COUNTRIES.find(c => c.code === data.country);
      const city = CITIES[data.country]?.find(c => c.name === data.city);
      const lat = city?.lat ?? country?.lat ?? null;
      const lng = city?.lng ?? country?.lng ?? null;
      return api.post("/api/auth/tenants/branches", {
        ...data,
        parentBranchId: data.parentBranchId || null,
        region: data.region || null,
        branchCode: data.branchCode || null,
        domainHint: data.domainHint || null,
        country: data.country || null,
        lat,
        lng }).then(r => r.data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-branches"] });
      qc.invalidateQueries({ queryKey: ["tenant-branches-tree"] });
      setShowForm(false);
      setForm(emptyForm);
      toast.success("Branch created");
    },
    onError: (e: unknown) => {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? "Failed to create branch";
      toast.error(msg);
    } });

  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<typeof form> }) => {
      const country = COUNTRIES.find(c => c.code === data.country);
      const city = data.country ? CITIES[data.country]?.find(c => c.name === data.city) : undefined;
      const lat = city?.lat ?? country?.lat ?? null;
      const lng = city?.lng ?? country?.lng ?? null;
      return api.patch(`/api/auth/tenants/branches/${id}`, {
        ...data,
        parentBranchId: data.parentBranchId || null,
        region: data.region || null,
        branchCode: data.branchCode || null,
        domainHint: data.domainHint || null,
        country: data.country || null,
        lat,
        lng }).then(r => r.data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-branches"] });
      qc.invalidateQueries({ queryKey: ["tenant-branches-tree"] });
      setEditBranch(null);
      setForm(emptyForm);
      toast.success("Branch updated");
    },
    onError: () => toast.error("Failed to update branch") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/tenants/branches/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-branches"] });
      qc.invalidateQueries({ queryKey: ["tenant-branches-tree"] });
      toast.success("Branch deleted");
    },
    onError: () => toast.error("Failed to delete branch") });

  function handleEdit(branch: Branch) {
    setEditBranch(branch);
    // Try to reverse-lookup city from lat/lng
    const countryCode = branch.country ?? "";
    let cityName = "";
    if (branch.lat != null && branch.lng != null && countryCode && CITIES[countryCode]) {
      const match = CITIES[countryCode].find(c =>
        Math.abs(c.lat - (branch.lat ?? 0)) < 0.5 && Math.abs(c.lng - (branch.lng ?? 0)) < 0.5
      );
      if (match) cityName = match.name;
    }
    setForm({
      name: branch.name,
      slug: branch.slug,
      branchType: branch.branchType,
      parentBranchId: branch.parentBranchId ?? "",
      region: branch.region ?? "",
      branchCode: branch.branchCode ?? "",
      domainHint: branch.domainHint ?? "",
      country: countryCode,
      city: cityName });
    setShowForm(true);
  }

  function handleDelete(id: string, name: string) {
    if (confirm(`Delete branch "${name}"? This cannot be undone.`)) {
      remove.mutate(id);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editBranch) {
      update.mutate({ id: editBranch.id, data: form });
    } else {
      create.mutate(form);
    }
  }

  const flatBranches = useMemo(() => {
    function flatten(nodes: Branch[]): Branch[] {
      return nodes.flatMap(n => [n, ...flatten(Array.isArray(n.children) ? n.children : [])]);
    }
    return flatten(tree);
  }, [tree]);

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)",
    borderRadius: 6, fontSize: "0.8125rem", boxSizing: "border-box" };

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      {/* Info banner */}
      <div style={{ padding: "1rem 1.25rem", background: "var(--op-accent-lt)", border: "1px solid var(--op-info-bg)", borderRadius: 10, fontSize: "0.8125rem", color: "var(--op-info)" }}>
        <strong>{t("settings.sections.branches", "Branches & Regions")}</strong> — {t("branches.hierarchyInfo", "Create branches, regions, or divisions under your organisation. Users can be assigned to specific branches with scoped access.")}
        <em style={{ display: "block", marginTop: 4 }}>{t("branches.hierarchyExample", "Example: HQ → North America → New York Office")}</em>
      </div>

      {/* Form */}
      <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>
            {editBranch ? `${t("branches.editBranch", "Edit")}: ${editBranch.name}` : t("settings.sections.branches", "Branches & Regions")}
          </h3>
          <button onClick={() => { setShowForm(s => !s); setEditBranch(null); setForm(emptyForm); }}
            style={{ padding: "0.375rem 0.875rem", background: showForm && !editBranch ? "transparent" : "var(--op-accent)", color: showForm && !editBranch ? "var(--op-gray-700)" : "#fff", border: showForm && !editBranch ? "1px solid var(--op-border-strong)" : "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}>
            {showForm && !editBranch ? t("actions.cancel", "Cancel") : t("branches.newBranch", "+ New Branch")}
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleSubmit} style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-bg)", display: "grid", gap: "0.875rem" }}>
            <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("common.name", "Name")} *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. New York Office" style={inputStyle} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("branches.slug", "Slug")} *</label>
                <input value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))} required placeholder="e.g. new-york-office" style={inputStyle} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("branches.branchType", "Type")}</label>
                <select value={form.branchType} onChange={e => setForm(f => ({ ...f, branchType: e.target.value as typeof form.branchType }))}
                  style={{ ...inputStyle, background: "#fff" }}>
                  {BRANCH_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "0.75rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("branches.parentBranch", "Parent Branch")}</label>
                <select value={form.parentBranchId} onChange={e => setForm(f => ({ ...f, parentBranchId: e.target.value }))}
                  style={{ ...inputStyle, background: "#fff" }}>
                  <option value="">{t("branches.rootLevel", "— Root level —")}</option>
                  {flatBranches.filter(b => !editBranch || b.id !== editBranch.id).map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("common.country", "Country")}</label>
                <select value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value, city: "" }))}
                  style={{ ...inputStyle, background: "#fff" }}>
                  <option value="">— Select country —</option>
                  {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("common.city", "City")}</label>
                <select value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                  style={{ ...inputStyle, background: "#fff" }} disabled={!form.country}>
                  <option value="">— Select city —</option>
                  {(Array.isArray(CITIES[form.country]) ? CITIES[form.country] : []).map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("branches.branchCode", "Branch Code")}</label>
                <input value={form.branchCode} onChange={e => setForm(f => ({ ...f, branchCode: e.target.value }))} placeholder="e.g. NYC-01" style={inputStyle} />
              </div>
            </div>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("common.state", "Region / State")}</label>
                <input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. California, Île-de-France" style={inputStyle} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("branches.domainHint", "Domain Hint")}</label>
                <input value={form.domainHint} onChange={e => setForm(f => ({ ...f, domainHint: e.target.value }))} placeholder="e.g. nyc.acme.com" style={inputStyle} />
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button type="submit" disabled={create.isPending || update.isPending}
                style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}>
                {create.isPending || update.isPending ? t("actions.saving", "Saving…") : editBranch ? t("branches.updateBranch", "Update Branch") : t("branches.createBranch", "Create Branch")}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setEditBranch(null); setForm(emptyForm); }}
                style={{ padding: "0.375rem 0.875rem", background: "transparent", color: "var(--op-gray-700)", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", cursor: "pointer" }}>
                {t("actions.cancel", "Cancel")}              </button>
            </div>
          </form>
        )}

        {/* Tabs: List / Map */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--op-border)", padding: "0 1.25rem" }}>
          {(["list", "map"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              style={{
                padding: "0.625rem 1rem", background: "none", border: "none", cursor: "pointer",
                fontSize: "0.8125rem", fontWeight: 600,
                color: activeTab === tab ? "var(--op-accent)" : "var(--op-muted)",
                borderBottom: activeTab === tab ? "2px solid var(--op-accent)" : "2px solid transparent",
                marginBottom: -1 }}>
              {tab === "list" ? t("branches.treeView", "Tree View") : t("branches.mapView", "Map View")}
            </button>
          ))}
        </div>

        {/* Tree view */}
        {activeTab === "list" && (
          <div style={{ padding: "0.75rem 1.25rem" }}>
            {isLoading ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>{t("actions.loading", "Loading…")}</div>
            ) : tree.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
                {t("branches.noBranches", "No branches yet. Create your first branch to build your organisation hierarchy.")}
              </div>
            ) : (
              tree.map(branch => (
                <BranchNode key={branch.id} branch={branch} depth={0} onEdit={handleEdit} onDelete={handleDelete} />
              ))
            )}
          </div>
        )}

        {/* Map view */}
        {activeTab === "map" && (
          <div style={{ padding: "0.75rem 1.25rem" }}>
            <BranchesMapView
              branches={flatBranches}
              onSelectBranch={(b) => { handleEdit(b as Branch); setActiveTab("list"); }}
            />
          </div>
        )}

        {branches.length > 0 && (
          <div style={{ padding: "0.625rem 1.25rem", borderTop: "1px solid var(--op-border)", background: "var(--op-bg)", fontSize: "0.75rem", color: "var(--op-muted)" }}>
            {t("branches.branchesTotal", "{{count}} branch(es) total", { count: branches.length })}
          </div>
        )}
      </div>
    </div>
  );
}
