import React from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface UserProfileData {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  role?: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  bio?: string;
  timezone?: string;
  avatarUrl?: string | null;
  isActive?: boolean;
  createdAt?: string;
}

interface TeamMembership {
  teamId: string;
  teamName: string;
  role: string;
}

interface ActivityItem {
  id: string;
  type: string;
  description: string;
  createdAt: string;
}

function Avatar({ name, size = 72, avatarUrl }: { name: string; size?: number; avatarUrl?: string | null }) {
  const initials = name.trim().split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const isFileId = avatarUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(avatarUrl)
    : false;
  const { data: resolvedUrl } = useQuery<string | null>({
    queryKey: ["avatar-url", avatarUrl],
    queryFn: async () => {
      if (!avatarUrl) return null;
      if (!isFileId) return avatarUrl;
      const r = await api.get(`/api/files/${avatarUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!avatarUrl,
    staleTime: 45 * 60 * 1000,
    retry: false });
  const displayUrl = resolvedUrl ?? null;
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: "var(--op-accent)", color: "#fff",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.32, fontWeight: 700, flexShrink: 0,
      overflow: "hidden", border: "3px solid rgba(255,255,255,0.3)" }}>
      {displayUrl
        ? <img src={displayUrl} alt={initials} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : initials}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{label}</span>
      <span style={{ fontSize: "0.875rem", color: "var(--op-brand-dk)" }}>{value}</span>
    </div>
  );
}

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  admin:              { bg: "var(--op-text)", color: "#fff" },
  manager:            { bg: "var(--op-info)", color: "#fff" },
  sales:              { bg: "var(--op-accent-lt)", color: "var(--op-accent)" },
  presales_engineer:  { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" },
  project_manager:    { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  support:            { bg: "var(--op-warning-bg)", color: "var(--op-chart-2)" },
  viewer:             { bg: "var(--op-bg)", color: "var(--op-muted)" } };

export default function UserProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  // Use navigation state as fallback when API is unavailable
  const navState = (location.state as { userProfile?: Record<string, unknown> } | null)?.userProfile;

  const { data: apiProfile, isLoading, isError } = useQuery<UserProfileData>({
    queryKey: ["users", id],
    queryFn: () => api.get(`/api/users/${id}`).then(r => r.data),
    enabled: !!id });

  // Build profile from API data OR navigation state
  const profile: UserProfileData | undefined = apiProfile ?? (navState ? {
    id: String(navState.id ?? id),
    userId: String(navState.id ?? id),
    firstName: String(navState.firstName ?? ""),
    lastName: String(navState.lastName ?? ""),
    email: String(navState.email ?? ""),
    role: navState.role ? String(navState.role) : undefined,
    department: navState.department ? String(navState.department) : undefined,
    avatarUrl: navState.avatarUrl ? String(navState.avatarUrl) : null,
    isActive: navState.status === "active" } : undefined);

  const { data: teamsData } = useQuery<{ teams?: TeamMembership[]; memberships?: TeamMembership[] }>({
    queryKey: ["users", id, "teams"],
    queryFn: () => api.get(`/api/users/${id}/teams`).then(r => r.data).catch(() => ({ teams: [] })),
    enabled: !!id });

  const { data: activityData } = useQuery<{ activities?: ActivityItem[]; items?: ActivityItem[] }>({
    queryKey: ["users", id, "activity"],
    queryFn: () => api.get(`/api/users/${id}/activity`).then(r => r.data).catch(() => ({ activities: [] })),
    enabled: !!id });

  const { data: ticketsData } = useQuery<{ tickets?: Record<string, unknown>[]; data?: Record<string, unknown>[]; items?: Record<string, unknown>[] }>({
    queryKey: ["tickets", "assignee", id],
    queryFn: () => api.get(`/api/tickets?assignedToId=${id}&limit=5`).then(r => r.data).catch(() => ({ tickets: [] })),
    enabled: !!id });

  const { data: projectsData } = useQuery<{ projects?: Record<string, unknown>[]; data?: Record<string, unknown>[]; items?: Record<string, unknown>[] }>({
    queryKey: ["projects", "member", id],
    queryFn: () => api.get(`/api/projects?memberId=${id}&limit=5`).then(r => r.data).catch(() => ({ projects: [] })),
    enabled: !!id });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  if ((isError && !profile) || (!isLoading && !profile)) {
    return (
      <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "2rem", textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.5rem" }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" fill="var(--op-muted)"/>
          </svg>
        </div>
        <div style={{ fontWeight: 600, color: "var(--op-brand-dk)", marginBottom: "0.25rem" }}>User not found</div>
        <div style={{ fontSize: "0.875rem", color: "var(--op-muted)", marginBottom: "1rem" }}>This user may have been removed or you don&apos;t have access.</div>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/settings/team")}>← Back to team</button>
      </div>
    );
  }

  if (!profile) return null;

  const name = `${profile.firstName} ${profile.lastName}`;
  const roleStyle = ROLE_COLORS[profile.role ?? ""] ?? { bg: "var(--op-bg)", color: "var(--op-muted)" };
  const teams: TeamMembership[] = teamsData?.teams ?? teamsData?.memberships ?? [];
  const activities: ActivityItem[] = activityData?.activities ?? activityData?.items ?? [];
  const tickets: Record<string, unknown>[] = ticketsData?.items ?? ticketsData?.tickets ?? ticketsData?.data ?? [];
  const projects: Record<string, unknown>[] = projectsData?.items ?? projectsData?.projects ?? projectsData?.data ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

      {/* Header card */}
      <div style={{
        background: "var(--op-text)",
        borderRadius: 12, padding: "1.5rem",
        display: "flex", alignItems: "center", gap: "1.25rem",
        color: "#fff" }}>
        <Avatar name={name} size={72} avatarUrl={profile.avatarUrl} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "1.25rem", fontWeight: 700, letterSpacing: "-0.01em" }}>{name}</div>
          {profile.jobTitle && <div style={{ fontSize: "0.875rem", opacity: 0.75, marginTop: 2 }}>{profile.jobTitle}</div>}
          <div style={{ fontSize: "0.8125rem", opacity: 0.65, marginTop: 2 }}>{profile.email}</div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.625rem", flexWrap: "wrap" }}>
            {profile.role && (
              <span style={{ fontSize: "0.6875rem", fontWeight: 700, background: roleStyle.bg, color: roleStyle.color, padding: "2px 10px", borderRadius: 20, border: "1px solid rgba(255,255,255,0.2)" }}>
                {profile.role.replace(/_/g, " ")}
              </span>
            )}
            {profile.department && (
              <span style={{ fontSize: "0.6875rem", background: "rgba(255,255,255,0.15)", color: "#fff", padding: "2px 10px", borderRadius: 20 }}>
                {profile.department.replace(/_/g, " ")}
              </span>
            )}
            <span style={{ fontSize: "0.6875rem", background: profile.isActive !== false ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)", color: profile.isActive !== false ? "var(--op-success)" : "var(--op-danger-bg)", padding: "2px 10px", borderRadius: 20 }}>
              {profile.isActive !== false ? "Active" : "Inactive"}
            </span>
          </div>
        </div>
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => navigate("/settings/team")}
          style={{ color: "rgba(255,255,255,0.7)", flexShrink: 0, alignSelf: "flex-start" }}
        >
          ← Back
        </button>
      </div>

      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>

        {/* Contact & info */}
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--op-muted)" }}>Contact Info</div>
          <InfoRow label="Email" value={profile.email} />
          <InfoRow label="Phone" value={profile.phone} />
          <InfoRow label="Job Title" value={profile.jobTitle} />
          <InfoRow label="Department" value={profile.department?.replace(/_/g, " ")} />
          <InfoRow label="Bio" value={profile.bio} />
          {profile.createdAt && (
            <InfoRow label="Member since" value={new Date(profile.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })} />
          )}
        </div>

        {/* Teams */}
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "1.25rem" }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--op-muted)", marginBottom: "0.875rem" }}>Teams</div>
          {teams.length === 0 ? (
            <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", textAlign: "center", padding: "1rem 0" }}>Not assigned to any team</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {teams.map((t, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.5rem 0.75rem", background: "var(--op-bg)", borderRadius: 8, border: "1px solid var(--op-border)" }}>
                  <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>{t.teamName}</span>
                  <span style={{ fontSize: "0.6875rem", background: "var(--op-accent-lt)", color: "var(--op-accent)", padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>{t.role}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Assigned tickets */}
      {tickets.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.875rem" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--op-muted)" }}>Assigned Tickets</div>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/tickets?assigneeId=${id}`)}>View all →</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {tickets.map((t, i) => (
              <div key={i}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.5rem 0.75rem", background: "var(--op-bg)", borderRadius: 8, border: "1px solid var(--op-border)", cursor: "pointer" }}
                onClick={() => navigate(`/tickets/${t.id}`)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.8125rem", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(t.title ?? t.subject ?? "Untitled")}</div>
                  {!!t.ticketNumber && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>#{String(t.ticketNumber ?? "")}</div>}
                </div>
                <span style={{ fontSize: "0.6875rem", background: "var(--op-bg)", color: "var(--op-muted)", padding: "2px 8px", borderRadius: 20, flexShrink: 0, marginLeft: "0.5rem" }}>{String(t.status ?? "")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Projects */}
      {projects.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.875rem" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--op-muted)" }}>Projects</div>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/projects?memberId=${id}`)}>View all →</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {projects.map((p, i) => (
              <div key={i}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.5rem 0.75rem", background: "var(--op-bg)", borderRadius: 8, border: "1px solid var(--op-border)", cursor: "pointer" }}
                onClick={() => navigate(`/projects/${p.id}`)}
              >
                <span style={{ fontSize: "0.8125rem", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(p.name ?? p.title ?? "Untitled")}</span>
                <span style={{ fontSize: "0.6875rem", background: "var(--op-bg)", color: "var(--op-muted)", padding: "2px 8px", borderRadius: 20, flexShrink: 0, marginLeft: "0.5rem" }}>{String(p.status ?? "")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent activity */}
      {activities.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, padding: "1.25rem" }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--op-muted)", marginBottom: "0.875rem" }}>Recent Activity</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
            {activities.slice(0, 8).map((a, i) => (
              <div key={i} style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--op-accent)", marginTop: 6, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.8125rem", color: "var(--op-brand-dk)" }}>{a.description}</div>
                  <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{new Date(a.createdAt).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}