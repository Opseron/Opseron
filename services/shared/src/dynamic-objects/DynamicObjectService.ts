import { eq, and, or, inArray, count as countFn, sql, lt, desc } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, AnyPgTable } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

export type FormulaValue = number | string | boolean | null;
export type RecordData = Record<string, unknown>;

export interface PaginatedResult<T> {
  data: T[];
  nextCursor: string | null;
  total: number;
}

/**
 * Field definition shape stored inside an object schema's `fieldsSchema`.
 * Mirrors the zod schema used at the API boundary (config-service), kept as a
 * plain type here since this service only reads the parsed shape.
 */
export type FieldDef = {
  fieldName: string;
  label: string;
  dataType: "text" | "number" | "date" | "boolean" | "select" | "multi_select" | "url" | "email" | "relation" | "formula";
  isRequired: boolean;
  selectOptions: string[];
  defaultValue: string | number | boolean | null;
  formula?: string;
  relationTarget?: string;
  isDeleted: boolean;
};

/**
 * A drizzle PgTable whose columns are accessed by name (the table identity is
 * only known at runtime via the constructor options). The intersection with
 * the accessed column props types the column lookups without requiring an
 * index signature that concrete PgTableWithColumns types do not have.
 */
type DynamicSchemaTable = AnyPgTable & {
  tenantId: AnyPgColumn;
  objectName: AnyPgColumn;
  isActive: AnyPgColumn;
};
type DynamicInstanceTable = AnyPgTable & {
  tenantId: AnyPgColumn;
  objectName: AnyPgColumn;
  id: AnyPgColumn;
  createdAt: AnyPgColumn;
  data: AnyPgColumn;
};
type DynamicRelationshipTable = AnyPgTable & {
  tenantId: AnyPgColumn;
  sourceId: AnyPgColumn;
  sourceType: AnyPgColumn;
  targetId: AnyPgColumn;
  targetType: AnyPgColumn;
};

/**
 * Rollup expression shape: SUM({<relationField>.<targetField>}) / COUNT({<relationField>}).
 * Kept in sync with the platform-svc formula engine (parseRollupFormula) — the
 * service mirrors the pattern so it can decide to resolve related records
 * without importing platform-svc code.
 */
const ROLLUP_PATTERN = /^(SUM|AVG|MIN|MAX|COUNT)\(\{([a-zA-Z_][a-zA-Z0-9_]*)(?:\.([a-zA-Z_][a-zA-Z0-9_]*))?\}\)$/i;

interface RollupRef {
  func: "SUM" | "AVG" | "MIN" | "MAX" | "COUNT";
  relationField: string;
  targetField: string | null;
}

function parseRollupRef(formula: string): RollupRef | null {
  if (!formula || formula.trim() === "") return null;
  const match = formula.trim().match(ROLLUP_PATTERN);
  if (!match) return null;
  return {
    func: match[1]!.toUpperCase() as RollupRef["func"],
    relationField: match[2]!,
    targetField: match[3] ?? null,
  };
}

export interface DynamicObjectServiceOptions {
  db: NodePgDatabase<Record<string, unknown>>;
  schemasTable: DynamicSchemaTable;
  instancesTable: DynamicInstanceTable;
  relationshipsTable?: DynamicRelationshipTable;
  evaluateFormula?: (formula: string, record: RecordData) => FormulaValue;
  evaluateRollupFormula?: (formula: string, mainRecord: RecordData, relatedRecords: RecordData[]) => FormulaValue;
}

export class DynamicObjectService {
  private db: NodePgDatabase<Record<string, unknown>>;
  private schemasTable: DynamicSchemaTable;
  private instancesTable: DynamicInstanceTable;
  private relationshipsTable?: DynamicRelationshipTable;
  private _evaluateFormula: (formula: string, record: RecordData) => FormulaValue;
  private _evaluateRollupFormula: (formula: string, mainRecord: RecordData, relatedRecords: RecordData[]) => FormulaValue;
  /** True when a formula engine was injected — formula fields are computed server-side then. */
  private hasFormulaEngine: boolean;

  constructor(options: DynamicObjectServiceOptions) {
    this.db = options.db;
    this.schemasTable = options.schemasTable;
    this.instancesTable = options.instancesTable;
    this.relationshipsTable = options.relationshipsTable;
    this._evaluateFormula = options.evaluateFormula ?? (() => null);
    this._evaluateRollupFormula = options.evaluateRollupFormula ?? (() => null);
    this.hasFormulaEngine = !!options.evaluateFormula;
  }

  async getSchema(tenantId: string, objectName: string): Promise<Record<string, unknown> | null> {
    const [schema] = await this.db
      .select()
      .from(this.schemasTable)
      .where(
        and(
          eq(this.schemasTable.tenantId, tenantId),
          eq(this.schemasTable.objectName, objectName),
          eq(this.schemasTable.isActive, true),
        ),
      )
      .limit(1);
    if (!schema) return null;

    const parentName = (schema.parentObjectName as string | null) ?? null;
    if (!parentName) return schema;

    // Resolve inheritance chain (parent fields first, child fields override) with cycle guard.
    const visited = new Set<string>([schema.objectName as string]);
    const inheritedFields: FieldDef[] = [];
    let currentName: string | null = parentName;
    while (currentName && !visited.has(currentName)) {
      visited.add(currentName);
      const [parent]: Array<Record<string, unknown>> = await this.db
        .select()
        .from(this.schemasTable)
        .where(
          and(
            eq(this.schemasTable.tenantId, tenantId),
            eq(this.schemasTable.objectName, currentName),
            eq(this.schemasTable.isActive, true),
          ),
        )
        .limit(1);
      if (!parent) break;
      const parentFields = ((parent.fieldsSchema as Record<string, unknown>)?.["fields"] ?? []) as FieldDef[];
      inheritedFields.unshift(...parentFields);
      currentName = (parent.parentObjectName as string | null) ?? null;
    }

    const ownFields = ((schema.fieldsSchema as Record<string, unknown>)?.["fields"] ?? []) as FieldDef[];
    const byName = new Map<string, FieldDef>();
    for (const f of [...inheritedFields, ...ownFields]) {
      byName.set(f.fieldName, f);
    }

    return { ...schema, fieldsSchema: { fields: [...byName.values()] } };
  }

  async getSchemas(tenantId: string): Promise<Record<string, unknown>[]> {
    return await this.db
      .select()
      .from(this.schemasTable)
      .where(
        and(
          eq(this.schemasTable.tenantId, tenantId),
          eq(this.schemasTable.isActive, true),
        ),
      );
  }

  async createInstance(
    tenantId: string,
    objectName: string,
    data: Record<string, unknown>,
    userId: string | null,
  ): Promise<Record<string, unknown>> {
    const schema = await this.getSchema(tenantId, objectName);
    if (!schema) throw new Error("SCHEMA_NOT_FOUND");

    const fieldsSchema = schema.fieldsSchema as Record<string, unknown>;
    const enriched = this.applyDefaults(fieldsSchema, data);
    const err = this.validateInstanceData(fieldsSchema, enriched);
    if (err) throw new Error(`VALIDATION_FAILED:${err}`);

    // Formula fields are computed after validation, before persistence. Rollup
    // expressions (SUM({rel.field})) resolve their related records here.
    const finalData = this.hasFormulaEngine ? await this.computeFormulaFields(tenantId, fieldsSchema, enriched) : enriched;

    const [record] = await this.db
      .insert(this.instancesTable)
      .values({
        tenantId,
        schemaId: schema.id,
        objectName,
        data: finalData,
        createdById: userId ?? null,
      })
      .returning();

    return record;
  }

  /** Fill missing field values from their defaultValue (including inherited parent fields). */
  applyDefaults(fieldsSchema: Record<string, unknown>, data: Record<string, unknown>): Record<string, unknown> {
    const fields = (fieldsSchema["fields"] as FieldDef[]) ?? [];
    const merged: Record<string, unknown> = { ...data };
    for (const field of fields) {
      if (field.isDeleted) continue;
      if (field.dataType === "formula") {
        // Formula fields are computed server-side — when a formula engine is
        // present, discard any client-provided value and never apply the
        // defaultValue (which may itself hold the expression) as a value.
        if (this.hasFormulaEngine) delete merged[field.fieldName];
        continue;
      }
      const val = merged[field.fieldName];
      if ((val === null || val === undefined || val === "") && field.defaultValue !== null && field.defaultValue !== undefined) {
        merged[field.fieldName] = field.defaultValue;
      }
    }
    return merged;
  }

  async updateInstance(
    tenantId: string,
    objectName: string,
    id: string,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const schema = await this.getSchema(tenantId, objectName);
    if (!schema) throw new Error("SCHEMA_NOT_FOUND");

    const existing = await this.getInstance(tenantId, objectName, id);
    if (!existing) throw new Error("RECORD_NOT_FOUND");

    const fieldsSchema = schema.fieldsSchema as Record<string, unknown>;
    const mergedData = this.applyDefaults(fieldsSchema, { ...(existing.data as Record<string, unknown>), ...data });
    const err = this.validateInstanceData(fieldsSchema, mergedData);
    if (err) throw new Error(`VALIDATION_FAILED:${err}`);

    // Formula fields are recomputed after validation, before persistence.
    const finalData = this.hasFormulaEngine ? await this.computeFormulaFields(tenantId, fieldsSchema, mergedData) : mergedData;

    const [updated] = await this.db
      .update(this.instancesTable)
      .set({ data: finalData, updatedAt: new Date() })
      .where(
        and(
          eq(this.instancesTable.id, id),
          eq(this.instancesTable.tenantId, tenantId),
          eq(this.instancesTable.objectName, objectName),
        ),
      )
      .returning();

    return updated;
  }

  async deleteInstance(
    tenantId: string,
    objectName: string,
    id: string,
  ): Promise<boolean> {
    const existing = await this.getInstance(tenantId, objectName, id);
    if (!existing) return false;

    const currentData = existing.data as Record<string, unknown>;
    const softDeleted = {
      ...currentData,
      _deleted: true,
      _deletedAt: new Date().toISOString(),
    };

    await this.db
      .update(this.instancesTable)
      .set({ data: softDeleted, updatedAt: new Date() })
      .where(
        and(
          eq(this.instancesTable.id, id),
          eq(this.instancesTable.tenantId, tenantId),
          eq(this.instancesTable.objectName, objectName),
        ),
      );

    if (this.relationshipsTable) {
      await this.db
        .delete(this.relationshipsTable)
        .where(
          and(
            eq(this.relationshipsTable.tenantId, tenantId),
            or(
              and(
                eq(this.relationshipsTable.sourceType, objectName),
                eq(this.relationshipsTable.sourceId, id),
              ),
              and(
                eq(this.relationshipsTable.targetType, objectName),
                eq(this.relationshipsTable.targetId, id),
              ),
            ),
          ),
        );
    }

    return true;
  }

  async getInstance(
    tenantId: string,
    objectName: string,
    id: string,
  ): Promise<Record<string, unknown> | null> {
    const [record] = await this.db
      .select()
      .from(this.instancesTable)
      .where(
        and(
          eq(this.instancesTable.id, id),
          eq(this.instancesTable.tenantId, tenantId),
          eq(this.instancesTable.objectName, objectName),
        ),
      )
      .limit(1);

    if (!record) return null;
    const recData = record.data as Record<string, unknown>;
    if (recData._deleted === true) return null;
    return record;
  }

  async getInstances(
    tenantId: string,
    objectName: string,
    filters?: Record<string, unknown>,
    options?: { cursor?: string; limit?: number },
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const requested = options?.limit;
  const limit =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.min(Math.max(Math.floor(requested), 1), 200)
      : 50;

    const conditions: SQL[] = [
      eq(this.instancesTable.tenantId, tenantId),
      eq(this.instancesTable.objectName, objectName),
      sql`(${this.instancesTable.data}->>'_deleted') IS NULL OR ${this.instancesTable.data}->>'_deleted' = 'false'`,
    ];

    if (options?.cursor) {
      conditions.push(lt(this.instancesTable.id, options.cursor));
    }

    if (filters && Object.keys(filters).length > 0) {
      for (const [key, value] of Object.entries(filters)) {
        if (typeof value === "string") {
          conditions.push(
            sql`${this.instancesTable.data}->>${key} ILIKE ${`%${value}%`}`,
          );
        } else {
          conditions.push(
            sql`${this.instancesTable.data}->>${key} = ${String(value)}`,
          );
        }
      }
    }

    const [{ total }] = await this.db
      .select({ total: countFn() })
      .from(this.instancesTable)
      .where(and(...conditions));

    const records = await this.db
      .select()
      .from(this.instancesTable)
      .where(and(...conditions))
      .orderBy(desc(this.instancesTable.createdAt), desc(this.instancesTable.id))
      .limit(limit + 1);

    const hasMore = records.length > limit;
    const data = hasMore ? records.slice(0, limit) : records;
    const nextCursor = hasMore && data.length > 0
      ? String((data[data.length - 1] as Record<string, unknown>).id ?? "") || null
      : null;

    return { data, nextCursor, total: Number(total) };
  }

  async searchInstances(
    tenantId: string,
    objectName: string,
    query: string,
  ): Promise<Record<string, unknown>[]> {
    const searchPattern = `%${query}%`;

    return await this.db
      .select()
      .from(this.instancesTable)
      .where(
        and(
          eq(this.instancesTable.tenantId, tenantId),
          eq(this.instancesTable.objectName, objectName),
          sql`(${this.instancesTable.data}->>'_deleted') IS NULL OR ${this.instancesTable.data}->>'_deleted' = 'false'`,
          sql`${this.instancesTable.data}::text ILIKE ${searchPattern}`,
        ),
      )
      .orderBy(desc(this.instancesTable.createdAt))
      .limit(100);
  }

  /**
   * Computes values for formula-typed fields from the record's other field
   * values. The field list comes from the object schema plus its inherited
   * parent schema (getSchema already resolves the inheritance chain), so
   * formulas may reference both own and inherited fields.
   *
   * Formula fields are read-only from the client's perspective: any value
   * present in `data` (payload or previously stored) is replaced by the
   * freshly computed result. Runs after validation, before persistence.
   *
   * Rollup expressions (SUM({related.amount}) / COUNT({related}) / ...) resolve
   * the related records through the relation field named in the expression and
   * aggregate over the target object's instances (tenant-scoped, soft-deleted
   * rows excluded). When the relation field is unset, the expression still
   * evaluates (COUNT → 0, aggregates → null).
   */
  private async computeFormulaFields(
    tenantId: string,
    fieldsSchema: Record<string, unknown>,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const fields = (fieldsSchema["fields"] as FieldDef[]) ?? [];
    const computed: Record<string, unknown> = { ...data };
    for (const field of fields) {
      if (field.isDeleted) continue;
      if (field.dataType !== "formula") continue;
      // Expression lives in `formula` (preferred) or the legacy defaultValue slot.
      const expression =
        typeof field.formula === "string" && field.formula.trim() !== ""
          ? field.formula
          : typeof field.defaultValue === "string" && field.defaultValue.trim() !== ""
            ? field.defaultValue
            : null;
      if (expression === null) {
        computed[field.fieldName] = null;
        continue;
      }
      const rollup = parseRollupRef(expression);
      if (rollup) {
        const related = await this.resolveRelatedRecords(tenantId, fieldsSchema, computed, rollup);
        computed[field.fieldName] = this._evaluateRollupFormula(expression, computed, related);
      } else {
        computed[field.fieldName] = this._evaluateFormula(expression, computed);
      }
    }
    return computed;
  }

  /**
   * Loads the related records for a rollup expression. The expression's
   * relation token must name a declared relation field; the record's value for
   * that field holds the related instance id(s) (single id or array of ids).
   * Rows are loaded from the target object's instances within the tenant.
   */
  private async resolveRelatedRecords(
    tenantId: string,
    fieldsSchema: Record<string, unknown>,
    data: Record<string, unknown>,
    rollup: RollupRef,
  ): Promise<RecordData[]> {
    const fields = (fieldsSchema["fields"] as FieldDef[]) ?? [];
    const relationField = fields.find(
      (f) => !f.isDeleted && f.fieldName === rollup.relationField && f.dataType === "relation",
    );
    if (!relationField || !relationField.relationTarget) return [];

    const raw = data[rollup.relationField];
    const ids = Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === "string")
      : typeof raw === "string" && raw.length > 0
        ? [raw]
        : [];
    if (ids.length === 0) return [];

    const rows = await this.db
      .select()
      .from(this.instancesTable)
      .where(
        and(
          eq(this.instancesTable.tenantId, tenantId),
          eq(this.instancesTable.objectName, relationField.relationTarget),
          inArray(this.instancesTable.id, ids),
          sql`(${this.instancesTable.data}->>'_deleted') IS NULL OR ${this.instancesTable.data}->>'_deleted' = 'false'`,
        ),
      );
    return rows.map((r) => ({ ...((r.data as Record<string, unknown>) ?? {}), id: r.id }));
  }

  evaluateFormula(formula: string, record: RecordData): FormulaValue {
    return this._evaluateFormula(formula, record);
  }

  evaluateRollup(
    formula: string,
    mainRecord: RecordData,
    relatedRecords: RecordData[],
  ): FormulaValue {
    return this._evaluateRollupFormula(formula, mainRecord, relatedRecords);
  }

  validateInstanceData(
    fieldsSchema: Record<string, unknown>,
    data: Record<string, unknown>,
  ): string | null {
    const fields = (fieldsSchema["fields"] as FieldDef[]) ?? [];
    // Soft-deleted fields stay declared so stale values carried over from
    // stored data do not trip the unknown-key rejection on update.
    const declared = new Set<string>();
    for (const field of fields) {
      declared.add(field.fieldName);
      if (field.isDeleted) continue;
      const val = data[field.fieldName];
      if (field.isRequired && (val === null || val === undefined || val === "")) {
        return `Field '${field.fieldName}' is required`;
      }
      if (val !== null && val !== undefined && val !== "") {
        if (!checkType(field, val)) {
          return `Field '${field.fieldName}' expects type '${field.dataType}'`;
        }
        if (field.dataType === "select") {
          const opts = field.selectOptions ?? [];
          if (opts.length > 0 && !opts.includes(val as string)) {
            return `Value '${String(val)}' is not a valid option for field '${field.fieldName}'`;
          }
        }
        if (field.dataType === "multi_select" && Array.isArray(val)) {
          const opts = field.selectOptions ?? [];
          if (opts.length > 0) {
            const invalid = (val as string[]).filter((v) => !opts.includes(v));
            if (invalid.length > 0) {
              return `Invalid options [${invalid.join(", ")}] for field '${field.fieldName}'`;
            }
          }
        }
      }
    }
    // Reject undeclared keys (aligns with the custom-field-values PUT path).
    // `_`-prefixed keys are internal metadata (_deleted, _deletedAt, ...).
    for (const key of Object.keys(data)) {
      if (key.startsWith("_")) continue;
      if (!declared.has(key)) {
        return `Unknown field '${key}' is not declared in the schema`;
      }
    }
    return null;
  }
}

function checkType(field: FieldDef, value: unknown): boolean {
  switch (field.dataType) {
    case "text": return typeof value === "string" && (value as string).length <= 500;
    case "number": return typeof value === "number" && !Number.isNaN(value);
    case "date": return typeof value === "string" && !Number.isNaN(Date.parse(value as string));
    case "boolean": return typeof value === "boolean";
    case "select": return typeof value === "string";
    case "multi_select":
      return Array.isArray(value) && (value as unknown[]).every((v) => typeof v === "string");
    case "url": return typeof value === "string" && /^https?:\/\/[^\s]+$/i.test(value as string);
    case "email": return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value as string);
    case "relation":
      // Relation fields store target instance ids — single id or array of ids.
      return (
        (typeof value === "string" && value.length > 0) ||
        (Array.isArray(value) &&
          (value as unknown[]).length > 0 &&
          (value as unknown[]).every((v) => typeof v === "string" && (v as string).length > 0))
      );
    case "formula":
      return typeof value === "number" || typeof value === "string" || typeof value === "boolean";
    default: return false;
  }
}
