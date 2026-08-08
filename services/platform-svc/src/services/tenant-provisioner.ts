import { eq } from 'drizzle-orm';
import { db, pool } from '../db.js';
import { tenants, type Tenant } from '@workspace/db/schema';

type NewTenant = typeof tenants.$inferInsert;

export interface CreateTenantParams {
  name: string;
  slug: string;
  tier: 'free' | 'starter' | 'business' | 'enterprise';
  region?: string;
  adminEmail?: string;
  metadata?: Record<string, unknown>;
}

export interface TenantConnection {
  host: string;
  port: number;
  database: string;
  user: string;
  schema?: string;
  connectionString: string;
}

const STORAGE_QUOTAS = {
  free: 1,
  starter: 5,
  business: 50,
  enterprise: 500,
};

const MAX_USERS = {
  free: 5,
  starter: 25,
  business: 100,
  enterprise: -1, // unlimited
};

const MAX_AUTOMATIONS = {
  free: 10,
  starter: 50,
  business: 200,
  enterprise: -1,
};

const MAX_API_CALLS = {
  free: 1000,
  starter: 10000,
  business: 100000,
  enterprise: -1,
};

export class TenantProvisioner {
  async createTenant(params: CreateTenantParams): Promise<Tenant> {
    const { name, slug, tier, region = 'af-casablanca-1', adminEmail, metadata = {} } = params;

    const existingTenant = await db.query.tenants.findFirst({
      where: eq(tenants.slug, slug),
    });

    if (existingTenant) {
      throw new Error(`Tenant with slug ${slug} already exists`);
    }

    const newTenant: NewTenant = {
      name,
      slug,
      tier,
      status: 'active',
      region,
      storageQuotaGb: STORAGE_QUOTAS[tier],
      maxUsers: MAX_USERS[tier],
      maxStorageGb: STORAGE_QUOTAS[tier],
      maxAutomations: MAX_AUTOMATIONS[tier],
      maxApiCallsPerMonth: MAX_API_CALLS[tier],
      provisioningStatus: 'pending',
      metadata: {
        adminEmail,
        ...metadata,
      },
    };

    const [created] = await db.insert(tenants).values(newTenant).returning();
    return created;
  }

  async provisionTenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.getTenant(tenantId);
    if (!tenant) {
      throw new Error('Tenant not found');
    }

    try {
      await db.update(tenants)
        .set({ provisioningStatus: 'in_progress' })
        .where(eq(tenants.id, tenantId));

      switch (tenant.tier) {
        case 'free':
        case 'starter':
          await this.provisionSchema(tenant);
          break;
        case 'business':
          await this.provisionDedicatedSchema(tenant);
          break;
        case 'enterprise':
          await this.provisionDedicatedDatabase(tenant);
          break;
      }

      const [updated] = await db.update(tenants)
        .set({
          provisioningStatus: 'completed',
          updatedAt: new Date(),
        })
        .where(eq(tenants.id, tenantId))
        .returning();

      return updated;
    } catch (error) {
      await db.update(tenants)
        .set({
          provisioningStatus: 'failed',
          provisioningError: error instanceof Error ? error.message : 'Unknown error',
        })
        .where(eq(tenants.id, tenantId));

      throw error;
    }
  }

  private async provisionSchema(tenant: Tenant): Promise<void> {
    const schemaName = `tenant_${tenant.slug.replace(/-/g, '_')}`;

    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);

    await db.update(tenants)
      .set({ schemaName })
      .where(eq(tenants.id, tenant.id));
  }

  private async provisionDedicatedSchema(tenant: Tenant): Promise<void> {
    const schemaName = `business_${tenant.slug.replace(/-/g, '_')}`;

    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);

    await db.update(tenants)
      .set({ schemaName })
      .where(eq(tenants.id, tenant.id));
  }

  private async provisionDedicatedDatabase(tenant: Tenant): Promise<void> {
    const dbName = `tenant_${tenant.slug.replace(/-/g, '_')}`;

    await pool.query(`CREATE DATABASE ${dbName}`);

    const dbUser = `tenant_${tenant.slug.replace(/-/g, '_')}_user`;
    const dbPassword = this.generateSecurePassword();

    await pool.query(`CREATE USER ${dbUser} WITH PASSWORD '${dbPassword}'`);
    await pool.query(`GRANT ALL PRIVILEGES ON DATABASE ${dbName} TO ${dbUser}`);
    await pool.query(`GRANT ALL ON SCHEMA public TO ${dbUser}`);

    const primaryDbHost = process.env.PRIMARY_DB_HOST || 'localhost';
    const primaryDbPort = parseInt(process.env.PRIMARY_DB_PORT || '5432', 10);

    await db.update(tenants)
      .set({
        databaseHost: primaryDbHost,
        databasePort: primaryDbPort,
        databaseName: dbName,
        databaseUser: dbUser,
      })
      .where(eq(tenants.id, tenant.id));
  }

  async getTenant(tenantId: string): Promise<Tenant | undefined> {
    return db.query.tenants.findFirst({
      where: eq(tenants.id, tenantId),
    });
  }

  async getTenantBySlug(slug: string): Promise<Tenant | undefined> {
    return db.query.tenants.findFirst({
      where: eq(tenants.slug, slug),
    });
  }

  async getTenantConnection(tenant: Tenant): Promise<TenantConnection> {
    if (tenant.tier === 'enterprise' && tenant.databaseName) {
      return {
        host: tenant.databaseHost || 'localhost',
        port: tenant.databasePort || 5432,
        database: tenant.databaseName,
        user: tenant.databaseUser || '',
        connectionString: `postgresql://${tenant.databaseUser}@${tenant.databaseHost}:${tenant.databasePort}/${tenant.databaseName}`,
      };
    }

    if (tenant.schemaName) {
      return {
        host: process.env.DATABASE_HOST || 'localhost',
        port: parseInt(process.env.DATABASE_PORT || '5432', 10),
        database: process.env.DATABASE_NAME || 'vadflow',
        user: process.env.DATABASE_USER || 'postgres',
        schema: tenant.schemaName,
        connectionString: `postgresql://${process.env.DATABASE_USER}@${process.env.DATABASE_HOST}:${process.env.DATABASE_PORT}/${process.env.DATABASE_NAME}?schema=${tenant.schemaName}`,
      };
    }

    return {
      host: process.env.DATABASE_HOST || 'localhost',
      port: parseInt(process.env.DATABASE_PORT || '5432', 10),
      database: process.env.DATABASE_NAME || 'vadflow',
      user: process.env.DATABASE_USER || 'postgres',
      connectionString: process.env.DATABASE_URL || '',
    };
  }

  async updateTenantStorage(tenantId: string, usedBytes: number): Promise<void> {
    await db.update(tenants)
      .set({ storageUsedGb: usedBytes })
      .where(eq(tenants.id, tenantId));
  }

  async suspendTenant(tenantId: string): Promise<void> {
    await db.update(tenants)
      .set({ status: 'suspended' })
      .where(eq(tenants.id, tenantId));
  }

  async activateTenant(tenantId: string): Promise<void> {
    await db.update(tenants)
      .set({ status: 'active' })
      .where(eq(tenants.id, tenantId));
  }

  async terminateTenant(tenantId: string): Promise<void> {
    const tenant = await this.getTenant(tenantId);
    if (!tenant) return;

    if (tenant.tier === 'enterprise' && tenant.databaseName) {
      await pool.query(`DROP DATABASE IF EXISTS ${tenant.databaseName}`);
      if (tenant.databaseUser) {
        await pool.query(`DROP USER IF EXISTS ${tenant.databaseUser}`);
      }
    } else if (tenant.schemaName) {
      await pool.query(`DROP SCHEMA IF EXISTS ${tenant.schemaName} CASCADE`);
    }

    await db.update(tenants)
      .set({ status: 'terminated' })
      .where(eq(tenants.id, tenantId));
  }

  private generateSecurePassword(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    for (let i = 0; i < 32; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
  }
}

export const tenantProvisioner = new TenantProvisioner();