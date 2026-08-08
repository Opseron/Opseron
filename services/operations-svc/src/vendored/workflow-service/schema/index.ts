import {
  workflowsTable, workflowRunsTable, workflowRunLogsTable,
  workflowVersionsTable, workflowExecutionsTable, workflowExecutionStepsTable,
  workflowTriggerEventTypeEnum, workflowActionNodeTypeEnum,
} from "@workspace/db/schema";
import { kafkaProcessedEventsTable } from "./kafkaProcessedEvents.js";
import { kafkaDlqTable } from "./kafkaDlq.js";
import { z } from "zod";

export {
  workflowsTable, workflowRunsTable, workflowRunLogsTable,
  workflowVersionsTable, workflowExecutionsTable, workflowExecutionStepsTable,
  workflowTriggerEventTypeEnum, workflowActionNodeTypeEnum,
  kafkaProcessedEventsTable, kafkaDlqTable,
};

export const insertWorkflowSchema = z.object({
  tenantId: z.string(),
  name: z.string().min(1),
  status: z.string().optional(),
  graph: z.any().optional(),
  createdByUserId: z.string().optional().nullable(),
  activeVersionNumber: z.number().int().optional().nullable(),
  triggerConfig: z.any().optional().nullable(),
  conditions: z.any().optional().nullable(),
  actions: z.any().optional().nullable(),
});

export const updateWorkflowSchema = z.object({
  name: z.string().min(1).optional(),
  status: z.enum(["draft", "active", "paused"]).optional(),
  graph: z.object({ nodes: z.array(z.unknown()), edges: z.array(z.unknown()), viewport: z.unknown().optional() }).optional(),
  triggerConfig: z.record(z.unknown()).optional().nullable(),
  conditions: z.array(z.record(z.unknown())).optional().nullable(),
  actions: z.array(z.record(z.unknown())).optional().nullable(),
});

export const insertWorkflowRunLogSchema = z.object({
  tenantId: z.string(),
  runId: z.string(),
  triggerEventType: z.string().optional().nullable(),
  triggerPayload: z.any().optional().nullable(),
  actionNodeType: z.string().optional().nullable(),
  actionOutcome: z.string().optional().nullable(),
  errorMessage: z.string().optional().nullable(),
});

export type { KafkaDlqEntry } from './kafkaDlq.js';
