import { and, desc, eq } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { mrpBomsTable, type MrpBom } from '../../schema/index.js';

export class BomRepository extends Repository<MrpBom> {
  protected get table() { return mrpBomsTable; }
  protected get db() { return db; }

  async findByProduct(productId: string, tenantId: string): Promise<MrpBom[]> {
    return this.findMany({
      tenantId,
      filters: { parentSkuId: productId },
      orderBy: [{ column: 'version', direction: 'desc' }],
    });
  }

  async getActive(tenantId: string): Promise<MrpBom[]> {
    return this.findMany({
      tenantId,
      filters: { status: 'active' },
      orderBy: [{ column: 'version', direction: 'desc' }],
    });
  }

  async getVersions(bomId: string): Promise<MrpBom[]> {
    const rows = await this.db.select().from(mrpBomsTable)
      .where(eq(mrpBomsTable.id, bomId))
      .limit(1);
    const bom = rows[0] as MrpBom | undefined;
    if (!bom) return [];
    const versions = await this.db.select().from(mrpBomsTable)
      .where(and(eq(mrpBomsTable.parentSkuId, bom.parentSkuId), eq(mrpBomsTable.tenantId, bom.tenantId)))
      .orderBy(desc(mrpBomsTable.version));
    return versions as unknown as MrpBom[];
  }
}
