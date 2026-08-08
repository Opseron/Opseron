import { and, eq, inArray } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { profilesTable, teamsTable, teamMembersTable, type Profile, type Team } from '../../schema/users/index.js';

export interface TeamMemberRecord {
  id: string;
  teamId: string;
  userId: string;
  role: string | null;
  joinedAt: Date;
}

export interface OrgChartNode {
  team: Team;
  children: OrgChartNode[];
}

export class ProfileRepository extends Repository<Profile> {
  protected get table() { return profilesTable; }
  protected get db() { return db; }

  async findByTeam(teamId: string, tenantId: string): Promise<Profile[]> {
    const members = await this.db.select({ userId: teamMembersTable.userId }).from(teamMembersTable)
      .where(eq(teamMembersTable.teamId, teamId));
    if (members.length === 0) return [];
    const userIds = members.map(m => m.userId);
    const rows = await this.db.select().from(profilesTable)
      .where(and(eq(profilesTable.tenantId, tenantId), inArray(profilesTable.userId, userIds)));
    return rows as unknown as Profile[];
  }

  async search(query: string, tenantId: string): Promise<Profile[]> {
    const lowerQuery = query.toLowerCase();
    return this.findMany({
      tenantId,
      filters: { isActive: true },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    }).then(rows =>
      rows.filter(r =>
        r.firstName?.toLowerCase().includes(lowerQuery) ||
        r.lastName?.toLowerCase().includes(lowerQuery) ||
        r.email?.toLowerCase().includes(lowerQuery) ||
        r.jobTitle?.toLowerCase().includes(lowerQuery)
      )
    );
  }

  async getTeamMembers(teamId: string): Promise<TeamMemberRecord[]> {
    const rows = await this.db.select().from(teamMembersTable)
      .where(eq(teamMembersTable.teamId, teamId));
    return rows as unknown as TeamMemberRecord[];
  }

  async getOrgChart(tenantId: string): Promise<OrgChartNode[]> {
    const teams = await this.db.select().from(teamsTable)
      .where(and(eq(teamsTable.tenantId, tenantId), eq(teamsTable.isActive, true)))
      .orderBy(teamsTable.name) as unknown as Team[];

    const nodes = new Map<string, OrgChartNode>();
    for (const team of teams) nodes.set(team.id, { team, children: [] });

    const roots: OrgChartNode[] = [];
    for (const team of teams) {
      const node = nodes.get(team.id);
      if (!node) continue;
      if (team.parentTeamId && nodes.has(team.parentTeamId)) {
        nodes.get(team.parentTeamId)?.children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }
}
