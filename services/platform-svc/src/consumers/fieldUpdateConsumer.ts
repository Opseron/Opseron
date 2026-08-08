/**
 * Platform-svc Kafka consumer for the `platform.event` topic.
 *
 * Listens for field update events and triggers formula recalculation
 * for any computed (formula) fields that reference the updated field.
 *
 * Requirement R12: formula recalculation within 5 seconds of source field update.
 *
 * Event envelope expected:
 *   { tenantId, eventType: "*.updated", entityType, entityId, payload: { fields: { fieldName: value } } }
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  configCustomFieldsTable,
  configCustomFieldValuesTable,
  configCustomObjectSchemasTable,
  configCustomObjectInstancesTable,
  kafkaDlqTable,
} from "../schema/index.js";
import { evaluateFormula, evaluateRollupFormula, parseRollupFormula } from "../engine/formulaEvaluator.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";
import { isAlreadyProcessed, markProcessed } from "@Opseron/shared/kafkaIdempotency.js";

const logger = pino({ base: { service: "platform-svc", consumer: "field-update" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const TOPIC = "platform.event";
const GROUP_ID = "platform-svc-field-update-group";
const CONSUMER_ID = "platform-svc-field-update-consumer";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FieldUpdateEvent {
  tenantId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  payload?: {
    fields?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

// ── Recalculation logic ───────────────────────────────────────────────────────

interface CustomObjectFieldDef {
  fieldName: string;
  label?: string;
  dataType: string;
  isDeleted?: boolean;
  formula?: string | null;
  defaultValue?: unknown;
  relationTarget?: string | null;
}

function formulaExpression(field: CustomObjectFieldDef): string | null {
  if (typeof field.formula === "string" && field.formula.trim() !== "") return field.formula;
  if (typeof field.defaultValue === "string" && field.defaultValue.trim() !== "") return field.defaultValue;
  return null;
}

/**
 * Loads the target-object records referenced by a relation field value
 * (single id or array of ids) within the tenant.
 */
async function loadRelatedRecords(
  tenantId: string,
  objectName: string,
  raw: unknown,
): Promise<Record<string, unknown>[]> {
  const ids = Array.isArray(raw)
    ? raw.filter((v): v is string => typeof v === "string")
    : typeof raw === "string" && raw.length > 0
      ? [raw]
      : [];
  if (ids.length === 0) return [];
  const rows = await db
    .select()
    .from(configCustomObjectInstancesTable)
    .where(
      and(
        eq(configCustomObjectInstancesTable.tenantId, tenantId),
        eq(configCustomObjectInstancesTable.objectName, objectName),
        inArray(configCustomObjectInstancesTable.id, ids),
        sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
      ),
    );
  return rows.map((r) => ({ ...((r.data as Record<string, unknown>) ?? {}), id: r.id }));
}

/**
 * Recomputes rollup formula fields on OTHER custom objects whose relation
 * fields target the updated entity (entityType = target objectName). Scans the
 * tenant's schemas for relation fields with matching relationTarget and
 * recomputes the affected formula fields on the main records referencing the
 * updated record id. Bounded: at most 100 main records per schema.
 */
async function recomputeCustomObjectRollups(
  tenantId: string,
  entityType: string,
  entityId: string,
): Promise<void> {
  const schemas = await db
    .select()
    .from(configCustomObjectSchemasTable)
    .where(
      and(
        eq(configCustomObjectSchemasTable.tenantId, tenantId),
        eq(configCustomObjectSchemasTable.isActive, true),
      ),
    );

  for (const schema of schemas) {
    const fields = ((schema.fieldsSchema as Record<string, unknown>)?.["fields"] ?? []) as CustomObjectFieldDef[];
    const active = fields.filter((f) => !f.isDeleted);
    const relationFields = active.filter(
      (f) => f.dataType === "relation" && f.relationTarget === entityType,
    );
    if (relationFields.length === 0) continue;

    const formulaFields = active.filter((f) => f.dataType === "formula");
    const affected = formulaFields.filter((f) => {
      const expr = formulaExpression(f);
      return (
        expr !== null &&
        relationFields.some((rel) => expr!.includes(`{${rel.fieldName}.`) || expr!.includes(`{${rel.fieldName}}`))
      );
    });
    if (affected.length === 0) continue;

    const referencingConditions = relationFields.map((rel) =>
      sql`(${configCustomObjectInstancesTable.data}->>${rel.fieldName} = ${entityId} OR ${configCustomObjectInstancesTable.data}->${rel.fieldName} @> ${JSON.stringify([entityId])}::jsonb)`,
    );

    const mains = await db
      .select()
      .from(configCustomObjectInstancesTable)
      .where(
        and(
          eq(configCustomObjectInstancesTable.tenantId, tenantId),
          eq(configCustomObjectInstancesTable.objectName, schema.objectName),
          sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
          or(...referencingConditions),
        ),
      )
      .limit(100);

    for (const main of mains) {
      const record: Record<string, unknown> = { ...((main.data as Record<string, unknown>) ?? {}) };
      for (const field of affected) {
        const expr = formulaExpression(field)!;
        const rollup = parseRollupFormula(expr);
        if (rollup) {
          const relationField = relationFields.find((r) => r.fieldName === rollup.relationField);
          const related = relationField
            ? await loadRelatedRecords(tenantId, entityType, record[relationField.fieldName])
            : [];
          record[field.fieldName] = evaluateRollupFormula(expr, record, related);
        } else {
          record[field.fieldName] = evaluateFormula(expr, record);
        }
      }
      await db
        .update(configCustomObjectInstancesTable)
        .set({ data: record as never, updatedAt: new Date() })
        .where(eq(configCustomObjectInstancesTable.id, main.id));
      logger.debug(
        { tenantId, objectName: schema.objectName, recordId: main.id, fieldNames: affected.map((f) => f.fieldName) },
        "Custom-object rollup fields recomputed",
      );
    }
  }
}

/**
 * Finds all formula fields for the given entityType that reference any of the
 * updated field names, then recomputes and persists their values.
 */
async function recalculateFormulaFields(
  tenantId: string,
  entityType: string,
  entityId: string,
  updatedFields: Record<string, unknown>,
): Promise<void> {
  // Fetch all active custom fields for this entity type (formula + input fields)
  const allFields = await db
    .select()
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.tenantId, tenantId),
        eq(configCustomFieldsTable.entityType, entityType),
        eq(configCustomFieldsTable.isActive, true),
      ),
    );

  const formulaFields = allFields.filter((f) => f.dataType === "formula");
  if (formulaFields.length === 0) return;

  // Fetch all current field values for this entity to build the record context
  const existingValues = await db
    .select()
    .from(configCustomFieldValuesTable)
    .where(
      and(
        eq(configCustomFieldValuesTable.tenantId, tenantId),
        eq(configCustomFieldValuesTable.entityType, entityType),
        eq(configCustomFieldValuesTable.entityId, entityId),
      ),
    );

  // Build record context from ALL field values — formulas reference input fields
  // too (e.g. {price} * {qty}), so map every customFieldId to its fieldName.
  const fieldNameByFieldId = new Map(allFields.map((f) => [f.id, f.fieldName]));
  const record: Record<string, unknown> = {};
  for (const val of existingValues) {
    const fieldName = fieldNameByFieldId.get(val.customFieldId);
    if (fieldName) record[fieldName] = val.value;
  }
  // Overlay the freshly updated fields
  Object.assign(record, updatedFields);

  // Determine which formula fields reference any of the updated field names
  const updatedFieldNames = new Set(Object.keys(updatedFields));

  for (const formulaField of formulaFields) {
    if (!formulaField.formula) continue;

    // Check if this formula references any of the updated fields
    const referencesUpdated = [...updatedFieldNames].some((name) =>
      formulaField.formula!.includes(`{${name}}`),
    );

    if (!referencesUpdated) continue;

    // Evaluate the formula
    const newValue = evaluateFormula(formulaField.formula, record);

    // Upsert the computed value
    const [existing] = await db
      .select({ id: configCustomFieldValuesTable.id })
      .from(configCustomFieldValuesTable)
      .where(
        and(
          eq(configCustomFieldValuesTable.tenantId, tenantId),
          eq(configCustomFieldValuesTable.customFieldId, formulaField.id),
          eq(configCustomFieldValuesTable.entityType, entityType),
          eq(configCustomFieldValuesTable.entityId, entityId),
        ),
      );

    if (existing) {
      await db
        .update(configCustomFieldValuesTable)
        .set({ value: newValue, updatedAt: new Date() })
        .where(eq(configCustomFieldValuesTable.id, existing.id));
    } else {
      await db.insert(configCustomFieldValuesTable).values({
        tenantId,
        customFieldId: formulaField.id,
        entityType,
        entityId,
        value: newValue,
      });
    }

    logger.debug(
      { tenantId, entityType, entityId, fieldName: formulaField.fieldName, newValue },
      "Formula field recalculated",
    );
  }
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const raw = msg.payload as Record<string, unknown>;

  const event: FieldUpdateEvent = {
    tenantId: String(raw.tenantId ?? msg.tenantId ?? ""),
    eventType: String(raw.eventType ?? ""),
    entityType: String(raw.entityType ?? ""),
    entityId: String(raw.entityId ?? ""),
    payload: (raw.payload as FieldUpdateEvent["payload"]) ?? undefined,
  };

  // Only process update events that carry field data
  if (!event.eventType.endsWith(".updated") && !event.eventType.endsWith(".field_updated")) {
    return;
  }

  if (!event.tenantId || !event.entityType || !event.entityId) {
    logger.warn({ event }, "Field update event missing required fields — skipping");
    return;
  }

  const updatedFields = event.payload?.fields;
  if (!updatedFields || typeof updatedFields !== "object" || Object.keys(updatedFields).length === 0) {
    return;
  }

  const eventId = String(msg.eventId ?? raw.eventId ?? `${TOPIC}-${Date.now()}`);

  if (await isAlreadyProcessed(db, eventId, CONSUMER_ID)) {
    logger.info({ eventId }, "field update event: already processed, skipping");
    return;
  }

  await withDlqFallback(
    async (evt: FieldUpdateEvent) => {
      await recalculateFormulaFields(
        evt.tenantId,
        evt.entityType,
        evt.entityId,
        evt.payload!.fields!,
      );
      await recomputeCustomObjectRollups(
        evt.tenantId,
        evt.entityType,
        evt.entityId,
      );
      await markProcessed(db, eventId, CONSUMER_ID);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    TOPIC,
    eventId,
    event.tenantId,
    event,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startFieldUpdateConsumer(): void {
  const consumer = new KafkaConsumer({
    clientId: "platform-svc-field-update",
    brokers: KAFKA_BROKERS,
  });

  consumer
    .subscribe([TOPIC], GROUP_ID, handleMessage)
    .then(() => {
      logger.info({ topic: TOPIC, groupId: GROUP_ID }, "Field update consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start field update consumer");
    });
}
