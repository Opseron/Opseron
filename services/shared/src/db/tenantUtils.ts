/**
 * Tenant-scoped database utilities
 * Provides helper functions for tenant isolation in database operations
 */

import type { Request } from "express";

export interface TenantScopedOptions {
  tenantId: string;
  schemaName?: string;
}

/**
 * Extract tenant configuration from request headers
 */
export function extractTenantFromRequest(req: Request): TenantScopedOptions | null {
  const tenantId = req.headers["x-tenant-id"];

  if (!tenantId) {
    return null;
  }

  const tenantIdStr = Array.isArray(tenantId) ? tenantId[0] : tenantId;

  if (!tenantIdStr || typeof tenantIdStr !== "string") {
    return null;
  }

  return {
    tenantId: tenantIdStr,
    schemaName: req.headers["x-tenant-schema"] as string | undefined,
  };
}

/**
 * Build WHERE clause for tenant isolation
 * Use this in raw SQL queries
 */
export function buildTenantWhereClause(tableName: string, tenantId: string): string {
  return `${tableName}.tenant_id = '${tenantId.replace(/'/g, "''")}'`;
}

/**
 * Sanitize tenant ID to prevent SQL injection
 */
export function sanitizeTenantId(tenantId: string): string {
  // UUID validation pattern
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(tenantId)) {
    throw new Error("Invalid tenant ID format");
  }

  return tenantId;
}

/**
 * Get schema-qualified table name for tenant
 */
export function getTenantTableName(baseTableName: string, schemaName?: string): string {
  if (schemaName) {
    return `${schemaName}.${baseTableName}`;
  }
  return baseTableName;
}

/**
 * Tenant-aware query builder helpers for Drizzle ORM
 * These are generic helpers - actual implementation depends on service schema
 */

export interface TenantColumnConfig {
  name: string;
  isRequired: boolean;
}

/**
 * Standard tenant columns that should exist in every table
 */
export const STANDARD_TENANT_COLUMNS = {
  tenantId: { name: "tenant_id", isRequired: true } as TenantColumnConfig,
  createdAt: { name: "created_at", isRequired: true } as TenantColumnConfig,
  updatedAt: { name: "updated_at", isRequired: true } as TenantColumnConfig,
  createdBy: { name: "created_by", isRequired: false } as TenantColumnConfig,
  updatedBy: { name: "updated_by", isRequired: false } as TenantColumnConfig,
  deletedAt: { name: "deleted_at", isRequired: false } as TenantColumnConfig,
};

/**
 * Validate tenant access to a resource
 * Throws error if resource doesn't belong to the tenant
 */
export function validateTenantResource(
  resourceTenantId: string,
  requestTenantId: string,
  resourceId?: string
): void {
  if (resourceTenantId !== requestTenantId) {
    const error = new Error("Access denied: resource belongs to different tenant") as Error & Record<string, unknown>;
    error.code = "TENANT_MISMATCH";
    error.resourceId = resourceId;
    throw error;
  }
}