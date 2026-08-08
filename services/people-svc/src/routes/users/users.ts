import { Router, Request, Response } from "express";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { profilesTable, teamsTable, teamMembersTable, insertProfileSchema, updateProfileSchema, insertTeamSchema, updateTeamSchema, type UserPreferences } from "../../schema/users/index.js";
import { deleteUser } from "../../hrIdentity.js";

const router = Router();

const tid = (req: Request) => String(req.headers["x-tenant-id"] ?? "");

function routeParam(req: Request, key: string): string {
  const v = req.params[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return String(v ?? "");
}

async function getMe(req: Request, res: Response) {
  const userId = String(req.headers["x-user-id"] ?? "").trim();
  const tenantId = String(req.headers["x-tenant-id"] ?? "").trim();
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const email = String(req.headers["x-user-email"] ?? "").trim();
  let profile = await db.query.profilesTable.findFirst({ where: eq(profilesTable.userId, userId) });
  if (!profile) {
    const local = email.includes("@") ? email.split("@")[0]! : "User";
    const safeEmail = email.includes("@") ? email : `user-${userId.slice(0, 8)}@users.opseron.local`;
    const [created] = await db.insert(profilesTable).values({ userId, tenantId, email: safeEmail, firstName: local.slice(0, 80) || "User", lastName: "" }).returning();
    profile = created!;
  }
  res.json(profile);
}

async function updateMyProfile(req: Request, res: Response) {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const userId = String(req.headers["x-user-id"] ?? "").trim();
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [updated] = await db.update(profilesTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(profilesTable.userId, userId)).returning();
  res.json(updated);
}

router.get("/me", getMe);
router.put("/me", updateMyProfile);
router.patch("/me", updateMyProfile);

router.post("/invite", async (req: Request, res: Response) => {
  try {
    const { email, role } = req.body as Record<string, string>;
    if (!email) { res.status(400).json({ error: "Email is required" }); return; }
    res.status(201).json({ message: "Invite sent", email, role: role ?? "viewer" });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.post("/accept-invite", async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body as Record<string, string>;
    if (!token || !password) { res.status(400).json({ error: "token and password are required" }); return; }
    res.status(200).json({ message: "Invite accepted" });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/teams", async (req: Request, res: Response) => {
  try {
    const teams = await db.query.teamsTable.findMany({ where: eq(teamsTable.tenantId, tid(req)) });
    res.json(teams);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.post("/teams", async (req: Request, res: Response) => {
  try {
    const parsed = insertTeamSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const [team] = await db.insert(teamsTable).values(parsed.data).returning();
    res.status(201).json(team);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/teams/hierarchy", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const teams = await db.query.teamsTable.findMany({ where: eq(teamsTable.tenantId, tenantId) });
  const teamIds = new Set(teams.map(t => t.id));
  const membersRows = (await db.query.teamMembersTable.findMany()).filter(m => teamIds.has(m.teamId));
  const profiles = await db.query.profilesTable.findMany({ where: eq(profilesTable.tenantId, tenantId) });
  const profileByUser = new Map(profiles.map(p => [p.userId, p]));
  const membersByTeam = new Map<string, typeof membersRows>();
  for (const m of membersRows) {
    if (!membersByTeam.has(m.teamId)) membersByTeam.set(m.teamId, []);
    membersByTeam.get(m.teamId)!.push(m);
  }
  function serializeTeam(t: typeof teams[0]): Record<string, unknown> {
    const lead = t.leadUserId ? profileByUser.get(t.leadUserId) ?? { userId: t.leadUserId, firstName: "", lastName: "", email: "" } : null;
    const mems = (membersByTeam.get(t.id) ?? []).map(m => ({ membershipId: m.id, userId: m.userId, role: m.role ?? "member", profile: profileByUser.get(m.userId) ?? { userId: m.userId, firstName: "?", lastName: "", email: "" } }));
    const children = teams.filter(c => c.parentTeamId === t.id).map(serializeTeam);
    return { id: t.id, name: t.name, description: t.description, leadUserId: t.leadUserId, lead, members: mems, children };
  }
  const roots = teams.filter(t => !t.parentTeamId).map(serializeTeam);
  res.json({ teams: roots, flat: teams.map(t => ({ id: t.id, name: t.name, parentTeamId: t.parentTeamId })) });
});

router.get("/teams/:teamId", async (req: Request, res: Response) => {
  try {
    const team = await db.query.teamsTable.findFirst({ where: and(eq(teamsTable.id, routeParam(req, "teamId")), eq(teamsTable.tenantId, tid(req))) });
    if (!team) { res.status(404).json({ error: "Team not found" }); return; }
    const members = await db.query.teamMembersTable.findMany({ where: eq(teamMembersTable.teamId, team.id) });
    const lead = team.leadUserId ? await db.query.profilesTable.findFirst({ where: eq(profilesTable.userId, team.leadUserId) }) : null;
    const membersDetailed = await Promise.all(members.map(async (m) => ({ ...m, profile: await db.query.profilesTable.findFirst({ where: eq(profilesTable.userId, m.userId) }) })));
    res.json({ ...team, lead, members: membersDetailed });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.patch("/teams/:teamId", async (req: Request, res: Response) => {
  try {
    const parsed = updateTeamSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const [updated] = await db.update(teamsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(teamsTable.id, routeParam(req, "teamId")), eq(teamsTable.tenantId, tid(req)))).returning();
    if (!updated) { res.status(404).json({ error: "Team not found" }); return; }
    res.json(updated);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.post("/teams/:teamId/members", async (req: Request, res: Response) => {
  try {
    const { userId: memberId, role } = req.body as { userId: string; role?: string };
    if (!memberId) { res.status(400).json({ error: "userId is required" }); return; }
    const [member] = await db.insert(teamMembersTable).values({ teamId: routeParam(req, "teamId"), userId: memberId, role }).returning();
    res.status(201).json(member);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.delete("/teams/:teamId/members/:memberId", async (req: Request, res: Response) => {
  try { await db.delete(teamMembersTable).where(eq(teamMembersTable.id, routeParam(req, "memberId"))); res.status(204).send(); }
  catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.delete("/teams/:teamId", async (req: Request, res: Response) => {
  try { await db.delete(teamsTable).where(and(eq(teamsTable.id, routeParam(req, "teamId")), eq(teamsTable.tenantId, tid(req)))); res.status(204).send(); }
  catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/", async (req: Request, res: Response) => {
  try {
    const { role, search } = req.query as Record<string, string>;
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    let query = sql`SELECT p.*, a.role FROM user_profiles p LEFT JOIN auth_users a ON a.id = p.user_id AND a.tenant_id = p.tenant_id`;
    if (branchId) {
      query = sql`SELECT p.*, a.role FROM user_profiles p LEFT JOIN auth_users a ON a.id = p.user_id AND a.tenant_id = p.tenant_id INNER JOIN auth_tenant_branch_users bu ON bu.user_id = p.user_id AND bu.root_tenant_id = p.tenant_id WHERE p.tenant_id = ${tenantId} AND bu.branch_id = ${branchId} ORDER BY p.created_at DESC`;
    } else {
      query = sql`SELECT p.*, a.role FROM user_profiles p LEFT JOIN auth_users a ON a.id = p.user_id AND a.tenant_id = p.tenant_id WHERE p.tenant_id = ${tenantId} ORDER BY p.created_at DESC`;
    }
    const rows = await db.execute<{ id: string; user_id: string; tenant_id: string; first_name: string; last_name: string; email: string; phone: string | null; job_title: string | null; department: string | null; avatar_url: string | null; bio: string | null; timezone: string; preferred_language: string; preferred_locale: string; is_active: boolean; created_at: string; updated_at: string; role: string | null; }>(query);
    let filtered = rows.rows.map(r => ({ id: r.id, userId: r.user_id, tenantId: r.tenant_id, firstName: r.first_name, lastName: r.last_name, email: r.email, phone: r.phone, jobTitle: r.job_title, department: r.department, avatarUrl: r.avatar_url, bio: r.bio, timezone: r.timezone, preferredLanguage: r.preferred_language, preferredLocale: r.preferred_locale, isActive: r.is_active, createdAt: r.created_at, updatedAt: r.updated_at, role: r.role ?? "viewer" }));
    if (role) filtered = filtered.filter(p => p.department === role);
    if (search) { const s = search.toLowerCase(); filtered = filtered.filter(p => p.firstName?.toLowerCase().includes(s) || p.lastName?.toLowerCase().includes(s) || p.email?.toLowerCase().includes(s)); }
    res.json(filtered);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = insertProfileSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const [profile] = await db.insert(profilesTable).values(parsed.data).returning();
    res.status(201).json(profile);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/usage", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
    const allProfiles = await db.query.profilesTable.findMany({ where: eq(profilesTable.tenantId, tenantId) });
    const activeUsers = allProfiles.filter(p => p.isActive !== false).length;
    res.json({ activeUsers, totalUsers: allProfiles.length, storageUsedMb: 0, storageLimitMb: 10240 });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/me/preferences", async (req: Request, res: Response) => {
  try {
    const userId = String(req.headers["x-user-id"] ?? "").trim();
    const tenantId = String(req.headers["x-tenant-id"] ?? "").trim();
    if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, userId), eq(profilesTable.tenantId, tenantId)) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }
    const prefs = (profile.preferences as UserPreferences | null) ?? {};
    res.json({ userId: profile.userId, preferences: prefs, notifications: prefs.notifications ?? { channels: { email: true, in_app: true, push: false }, emailFrequency: 'instant', eventTypes: {} }, lockScreen: prefs.lockScreen ?? null });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.patch("/me/preferences", async (req: Request, res: Response) => {
  try {
    const userId = String(req.headers["x-user-id"] ?? "").trim();
    const tenantId = String(req.headers["x-tenant-id"] ?? "").trim();
    if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, userId), eq(profilesTable.tenantId, tenantId)) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }
    const currentPrefs = (profile.preferences as UserPreferences | null) ?? {};
    const incoming = req.body as Partial<UserPreferences>;
    const merged: UserPreferences = { ...currentPrefs, ...incoming, notifications: { ...currentPrefs.notifications, ...(incoming.notifications ?? {}), channels: { ...currentPrefs.notifications?.channels, ...(incoming.notifications?.channels ?? {}) }, eventTypes: { ...currentPrefs.notifications?.eventTypes, ...(incoming.notifications?.eventTypes ?? {}) } }, lockScreen: { ...(currentPrefs.lockScreen ?? {}), ...(incoming.lockScreen ?? {}) } };
    const [updated] = await db.update(profilesTable).set({ preferences: merged, updatedAt: new Date() }).where(and(eq(profilesTable.userId, userId), eq(profilesTable.tenantId, tenantId))).returning();
    res.json({ userId: updated!.userId, preferences: updated!.preferences, notifications: (updated!.preferences as UserPreferences | null)?.notifications ?? {}, lockScreen: (updated!.preferences as UserPreferences | null)?.lockScreen ?? null });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/:userId/preferences", async (req: Request, res: Response) => {
  try {
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req))) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }
    const prefs = (profile.preferences as UserPreferences | null) ?? {};
    res.json({ userId: profile.userId, preferences: prefs, notifications: prefs.notifications ?? { channels: { email: true, in_app: true, push: false }, emailFrequency: 'instant', eventTypes: {} } });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.patch("/:userId/preferences", async (req: Request, res: Response) => {
  try {
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req))) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }
    const currentPrefs = (profile.preferences as UserPreferences | null) ?? {};
    const incoming = req.body as Partial<UserPreferences>;
    const merged: UserPreferences = { ...currentPrefs, ...incoming, notifications: { ...currentPrefs.notifications, ...(incoming.notifications ?? {}), channels: { ...currentPrefs.notifications?.channels, ...(incoming.notifications?.channels ?? {}) }, eventTypes: { ...currentPrefs.notifications?.eventTypes, ...(incoming.notifications?.eventTypes ?? {}) } }, lockScreen: { ...(currentPrefs.lockScreen ?? {}), ...(incoming.lockScreen ?? {}) } };
    const [updated] = await db.update(profilesTable).set({ preferences: merged, updatedAt: new Date() }).where(and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req)))).returning();
    res.json({ userId: updated!.userId, preferences: updated!.preferences, notifications: (updated!.preferences as UserPreferences | null)?.notifications ?? {}, lockScreen: (updated!.preferences as UserPreferences | null)?.lockScreen ?? null });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/:userId", async (req: Request, res: Response) => {
  try {
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req))) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }
    res.json(profile);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/:userId/teams", async (req: Request, res: Response) => {
  try {
    const userId = routeParam(req, "userId");
    const memberships = await db.query.teamMembersTable.findMany({ where: eq(teamMembersTable.userId, userId) });
    const teamIds = memberships.map(m => m.teamId);
    if (teamIds.length === 0) { res.json([]); return; }
    const teams = await db.query.teamsTable.findMany({ where: eq(teamsTable.tenantId, tid(req)) });
    const userTeams = teams.filter(t => teamIds.includes(t.id));
    res.json(userTeams);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/:userId/activity", async (req: Request, res: Response) => {
  try {
    const collabUrl = process.env["COLLAB_SERVICE_URL"] ?? "http://localhost:3010";
    const r = await fetch(`${collabUrl}/activity?userId=${req.params["userId"]}`, {
      headers: { "x-tenant-id": req.headers["x-tenant-id"] as string ?? "", "x-user-id": req.headers["x-user-id"] as string ?? "" },
    });
    if (!r.ok) { res.json([]); return; }
    const data = await r.json() as { items?: unknown[]; data?: unknown[] } | unknown[];
    res.json(Array.isArray(data) ? data : ((data as { items?: unknown[]; data?: unknown[] }).items ?? (data as { items?: unknown[]; data?: unknown[] }).data ?? []));
  } catch { res.json([]); }
});

router.put("/:userId", async (req: Request, res: Response) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const [updated] = await db.update(profilesTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req)))).returning();
    if (!updated) { res.status(404).json({ error: "User not found" }); return; }
    res.json(updated);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.patch("/:userId", async (req: Request, res: Response) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const [updated] = await db.update(profilesTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(profilesTable.userId, routeParam(req, "userId")), eq(profilesTable.tenantId, tid(req)))).returning();
    if (!updated) { res.status(404).json({ error: "User not found" }); return; }
    res.json(updated);
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

router.delete("/:userId", async (req: Request, res: Response) => {
  try {
    const userId = routeParam(req, "userId");
    const tenantId = tid(req);
    if (!userId || !tenantId) { res.status(400).json({ error: "userId and x-tenant-id are required" }); return; }
    const profile = await db.query.profilesTable.findFirst({ where: and(eq(profilesTable.userId, userId), eq(profilesTable.tenantId, tenantId)) });
    if (!profile) { res.status(404).json({ error: "User not found" }); return; }

    // P3.6.5: REAL removal of the auth account (revokes sessions, branch
    // memberships, invites, user_profiles and the auth_users row) via the
    // auth-service internal bridge. Best-effort: local profile soft-deactivation
    // still runs so the HR write never fails.
    const removed = await deleteUser(tenantId, userId);

    const [updated] = await db.update(profilesTable).set({ isActive: false, updatedAt: new Date() }).where(eq(profilesTable.userId, userId)).returning();
    res.json({ message: removed ? "User removed" : "User deactivated", user: updated, iamRemoved: removed });
  } catch (_e) { res.status(500).json({ error: "Internal server error" }); }
});

export default router;
