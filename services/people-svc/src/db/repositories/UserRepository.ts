import { eq, ilike, or } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { profilesTable, type Profile } from '../../schema/users/index.js';

export class UserRepository extends Repository<Profile> {
  protected get table() { return profilesTable; }
  protected get db() { return db; }

  async findByEmail(email: string): Promise<Profile | undefined> {
    const rows = await this.db.select().from(profilesTable)
      .where(eq(profilesTable.email, email))
      .limit(1);
    return rows[0] as Profile | undefined;
  }

  async search(query: string): Promise<Profile[]> {
    const pattern = `%${query}%`;
    const rows = await this.db.select().from(profilesTable)
      .where(or(
        ilike(profilesTable.firstName, pattern),
        ilike(profilesTable.lastName, pattern),
        ilike(profilesTable.email, pattern),
      ))
      .limit(50);
    return rows as unknown as Profile[];
  }

  async getActive(tenantId: string): Promise<Profile[]> {
    return this.findMany({
      tenantId,
      filters: { isActive: true },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }
}
