import { and, eq, sql } from 'drizzle-orm';
import type { ImportJobPayload } from '@Opseron/shared/import/types.js';
import { logger } from '../logger.js';
import { db } from '../db.js';
import {
  platformImportJobsTable,
  configCustomObjectSchemasTable,
  configCustomObjectInstancesTable,
} from '../schema/index.js';

// ── Standard-entity import targets ─────────────────────────────────────────────
// Owning-service endpoints that accept a JSON array of records and upsert.
// sales-svc serves /api/crm + /api/catalog (port 3003); people-svc serves /api/hr (port 3010).
const IMPORT_TARGETS: Record<string, { url: string; path: string }> = {
  accounts: {
    url: process.env['LEAD_SERVICE_URL'] ?? 'http://localhost:3003',
    path: '/api/crm/csv-import/customers',
  },
  contacts: {
    url: process.env['LEAD_SERVICE_URL'] ?? 'http://localhost:3003',
    path: '/api/crm/csv-import/contacts',
  },
  products: {
    url: process.env['LEAD_SERVICE_URL'] ?? 'http://localhost:3003',
    path: '/api/catalog/bulk-import/',
  },
  employees: {
    url: process.env['PEOPLE_SERVICE_URL'] ?? 'http://localhost:3010',
    path: '/api/hr/csv-import/employees',
  },
};

export function isCustomObjectTarget(entityType: string): boolean {
  return !(entityType in IMPORT_TARGETS);
}

export async function getCustomObjectSchema(tenantId: string, objectName: string): Promise<Record<string, unknown> | null> {
  const [schema] = await db
    .select()
    .from(configCustomObjectSchemasTable)
    .where(and(eq(configCustomObjectSchemasTable.tenantId, tenantId), eq(configCustomObjectSchemasTable.objectName, objectName), eq(configCustomObjectSchemasTable.isActive, true)))
    .limit(1);
  return schema ?? null;
}

// ── Durable job-state persistence ──────────────────────────────────────────────

export async function upsertJobRecord(payload: ImportJobPayload, patch: Partial<typeof platformImportJobsTable.$inferSelect>): Promise<void> {
  try {
    const existing = await db
      .select({ id: platformImportJobsTable.id })
      .from(platformImportJobsTable)
      .where(and(eq(platformImportJobsTable.id, payload.importJobId), eq(platformImportJobsTable.tenantId, payload.tenantId)))
      .limit(1);

    if (existing.length > 0) {
      await db.update(platformImportJobsTable).set({ ...patch, updatedAt: new Date() }).where(eq(platformImportJobsTable.id, payload.importJobId));
    } else {
      await db.insert(platformImportJobsTable).values({
        id: payload.importJobId,
        tenantId: payload.tenantId,
        userId: payload.userId || null,
        entityType: payload.entityType,
        fileName: payload.fileName,
        fileFormat: payload.fileFormat,
        status: patch.status ?? 'pending',
        progress: patch.progress ?? 0,
        totalRows: patch.totalRows ?? 0,
        imported: patch.imported ?? 0,
        skipped: patch.skipped ?? 0,
        errorCount: patch.errorCount ?? 0,
        errors: patch.errors ?? [],
        duplicateCount: patch.duplicateCount ?? 0,
        fieldMappings: payload.fieldMappings as never,
        startedAt: patch.startedAt ?? new Date(),
        completedAt: patch.completedAt ?? null,
      });
    }
  } catch (err) {
    logger.warn({ err, importJobId: payload.importJobId }, 'Failed to persist import job record');
  }
}

// ── Custom-object persistence ──────────────────────────────────────────────────

interface SchemaFieldDef {
  fieldName: string;
  label?: string;
  dataType?: string;
  isRequired?: boolean;
  isUnique?: boolean;
  isDeleted?: boolean;
}

export function validateInstanceRow(fields: SchemaFieldDef[], row: Record<string, unknown>): string | null {
  for (const field of fields) {
    if (field.isDeleted) continue;
    const val = row[field.fieldName];
    if (field.isRequired && (val === null || val === undefined || val === '')) {
      return `Field '${field.fieldName}' is required`;
    }
    if (val === null || val === undefined || val === '') continue;
    const type = field.dataType ?? 'text';
    const ok =
      type === 'text' || type === 'url' || type === 'email' || type === 'select'
        ? typeof val === 'string'
        : type === 'number'
          ? typeof val === 'number'
          : type === 'date'
            ? typeof val === 'string' && !Number.isNaN(Date.parse(val as string))
            : type === 'boolean'
              ? typeof val === 'boolean'
              : type === 'multi_select'
                ? Array.isArray(val)
                : type === 'relation' || type === 'formula'
                  ? true
                  : false;
    if (!ok) return `Field '${field.fieldName}' expects type '${type}'`;
  }
  return null;
}

/**
 * Derives a natural key field for idempotent custom-object imports.
 * Priority: an explicitly unique/identifier field → email field → name-like field.
 * Returns null when the schema has no usable natural key (plain insert fallback).
 */
function resolveNaturalKeyField(fields: SchemaFieldDef[]): string | null {
  for (const f of fields) {
    if (f.isDeleted) continue;
    if (f.isUnique === true) return f.fieldName;
  }
  const byType = fields.find(f => !f.isDeleted && f.dataType === 'email');
  if (byType) return byType.fieldName;
  const byName = fields.find(f => !f.isDeleted && /^(name|identifier|code|sku|reference)$/i.test(f.fieldName));
  return byName?.fieldName ?? null;
}

export async function persistCustomObjectBatch(
  tenantId: string,
  objectName: string,
  userId: string,
  batch: Record<string, unknown>[],
): Promise<{ inserted: number; errors: Array<{ row: number; field: string; message: string }> }> {
  const schema = await getCustomObjectSchema(tenantId, objectName);
  if (!schema) {
    throw new Error(`No active custom object schema found for '${objectName}'`);
  }

  const fields = ((schema.fieldsSchema as { fields?: SchemaFieldDef[] })?.fields ?? []) as SchemaFieldDef[];
  const values: Array<Record<string, unknown>> = [];
  const valueRowNumbers: number[] = [];
  const errors: Array<{ row: number; field: string; message: string }> = [];

  for (let i = 0; i < batch.length; i++) {
    const row = batch[i]!;
    const err = validateInstanceRow(fields, row);
    if (err) {
      errors.push({ row: i + 1, field: '_record', message: err });
      continue;
    }
    values.push({
      tenantId,
      schemaId: schema.id,
      objectName,
      data: row as never,
      createdById: userId || null,
    });
    valueRowNumbers.push(i + 1);
  }

  if (values.length === 0) return { inserted: 0, errors };

  // ── Natural-key idempotency ─────────────────────────────────────────────────
  // BullMQ retries would otherwise insert duplicate rows on re-run. When the
  // schema exposes a natural key (unique/email/name field), match existing
  // instances by data->>naturalKey and UPSERT instead of duplicating.
  const naturalKey = resolveNaturalKeyField(fields);
  if (!naturalKey) {
    // No dedupe possible — insert plainly, but atomically: a failed insert
    // rolls back the whole batch instead of leaving partial rows.
    return db
      .transaction(async (tx) => {
        const rows = await tx
          .insert(configCustomObjectInstancesTable)
          .values(values as never[])
          .returning({ id: configCustomObjectInstancesTable.id });
        return { inserted: rows.length, errors };
      })
      .catch((err) => {
        throw new Error(`Custom object batch insert failed: ${(err as Error).message}`);
      });
  }

  const rowByKey = new Map<string, Record<string, unknown>>();
  for (let j = 0; j < values.length; j++) {
    const row = values[j]!;
    const data = row['data'] as Record<string, unknown> | null | undefined;
    const raw = data?.[naturalKey];
    if (raw === null || raw === undefined || raw === '') {
      // Rows without a natural-key value cannot be deduplicated — record them
      // as failed/skipped instead of silently dropping them.
      errors.push({ row: valueRowNumbers[j]!, field: naturalKey, message: `Missing natural key '${naturalKey}' — row skipped` });
      continue;
    }
    rowByKey.set(String(raw), data!);
  }

  if (rowByKey.size === 0) return { inserted: 0, errors };

  // ── Atomic UPSERT with per-row error reporting ──────────────────────────────
  // The dedupe SELECT and the INSERT/UPDATE run in ONE transaction so a failure
  // rolls back the whole batch. Repository.upsert(conflictTarget) is not usable
  // here: the natural key lives inside the JSONB `data` column and the table
  // has no unique index on it, so ON CONFLICT has no arbiter. Instead a
  // transaction-scoped advisory lock serializes concurrent imports of the same
  // object, closing the SELECT-then-INSERT race without a schema change.
  return db
    .transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`import:${tenantId}:${objectName}`}))`);

      const keys = [...rowByKey.keys()];
      const existing = await tx
        .select({ id: configCustomObjectInstancesTable.id, data: configCustomObjectInstancesTable.data })
        .from(configCustomObjectInstancesTable)
        .where(
          and(
            eq(configCustomObjectInstancesTable.tenantId, tenantId),
            eq(configCustomObjectInstancesTable.objectName, objectName),
            sql`${configCustomObjectInstancesTable.data}->>${naturalKey} IN (${keys})`,
          ),
        );

      const existingIds = new Map<string, string>();
      for (const row of existing) {
        const data = row.data as Record<string, unknown> | null | undefined;
        const key = data?.[naturalKey];
        if (key === null || key === undefined) continue;
        existingIds.set(String(key), row.id);
      }

      let inserted = 0;
      const inserts: Array<Record<string, unknown>> = [];
      for (const [key, data] of rowByKey) {
        const existingId = existingIds.get(key);
        if (existingId) {
          await tx
            .update(configCustomObjectInstancesTable)
            .set({ data: data as never, updatedAt: new Date() })
            .where(eq(configCustomObjectInstancesTable.id, existingId));
        } else {
          inserts.push({
            tenantId,
            schemaId: schema.id,
            objectName,
            data,
            createdById: userId || null,
          });
        }
      }

      if (inserts.length > 0) {
        const rows = await tx
          .insert(configCustomObjectInstancesTable)
          .values(inserts as never[])
          .returning({ id: configCustomObjectInstancesTable.id });
        inserted = rows.length;
      }

      return { inserted, errors };
    })
    .catch((err) => {
      throw new Error(`Custom object batch import failed: ${(err as Error).message}`);
    });
}

// ── Standard-entity HTTP dispatch ──────────────────────────────────────────────

interface ImportTargetResponse {
  created?: number;
  updated?: number;
  total?: number;
  imported?: number;
  error?: string;
  details?: unknown;
}

export async function dispatchStandardEntityBatch(
  entityType: string,
  tenantId: string,
  userId: string,
  batch: Record<string, unknown>[],
): Promise<{ imported: number; skipped: number; errors: Array<{ row: number; field: string; message: string }> }> {
  const target = IMPORT_TARGETS[entityType];
  if (!target) {
    return {
      imported: 0,
      skipped: batch.length,
      errors: [{ row: 0, field: '_batch', message: `No import target configured for entity type '${entityType}'. Use a custom object import instead.` }],
    };
  }

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-tenant-id': tenantId,
  };
  if (userId) headers['x-user-id'] = userId;

  const res = await fetch(`${target.url.replace(/\/$/, '')}${target.path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(batch),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    return {
      imported: 0,
      skipped: batch.length,
      errors: [{ row: 0, field: '_batch', message: `Import target returned HTTP ${res.status}: ${bodyText.slice(0, 300)}` }],
    };
  }

  const body = (await res.json().catch(() => ({}))) as ImportTargetResponse;
  const imported = Number(body.created ?? 0) + Number(body.updated ?? 0) + Number(body.imported ?? 0);
  return { imported, skipped: batch.length - imported, errors: [] };
}

// ── Standard-entity target fields (for mapping suggestion + validation) ───────

export const ENTITY_FIELDS: Record<string, Array<{ name: string; aliases: string[] }>> = {
  accounts: [
    { name: 'companyName', aliases: ['company', 'company_name', 'name', 'organisation', 'organization'] },
    { name: 'industry', aliases: ['sector', 'sector_name'] },
    { name: 'sizeTier', aliases: ['size', 'size_tier', 'tier', 'employee_count', 'employees'] },
    { name: 'website', aliases: ['url', 'web', 'domain'] },
    { name: 'billingAddress', aliases: ['address', 'billing_address', 'street'] },
  ],
  contacts: [
    { name: 'firstName', aliases: ['first_name', 'first', 'given_name', 'fname'] },
    { name: 'lastName', aliases: ['last_name', 'last', 'family_name', 'surname', 'lname'] },
    { name: 'email', aliases: ['email_address', 'mail', 'e_mail'] },
    { name: 'phone', aliases: ['phone_number', 'mobile', 'tel', 'telephone'] },
    { name: 'jobTitle', aliases: ['job_title', 'title', 'position', 'role'] },
  ],
  products: [
    { name: 'name', aliases: ['product_name', 'title', 'item'] },
    { name: 'description', aliases: ['desc', 'details', 'long_description'] },
    { name: 'category', aliases: ['category_name', 'product_category'] },
    { name: 'unitOfMeasure', aliases: ['unit', 'uom', 'unit_of_measure'] },
    { name: 'lifecycleStatus', aliases: ['status', 'lifecycle'] },
  ],
  employees: [
    { name: 'firstName', aliases: ['first_name', 'first', 'given_name', 'fname'] },
    { name: 'lastName', aliases: ['last_name', 'last', 'family_name', 'surname', 'lname'] },
    { name: 'email', aliases: ['email_address', 'mail', 'e_mail'] },
    { name: 'phone', aliases: ['phone_number', 'mobile', 'tel'] },
    { name: 'jobTitle', aliases: ['job_title', 'title', 'position'] },
  ],
};
