/**
 * Copilot Action Dispatcher
 *
 * Detects workflow and record action intents from the last user message,
 * executes the appropriate action, and returns a structured result that
 * the chat route injects into the AI context before streaming.
 *
 * This is the bridge between the AI chat pipeline and the concrete
 * workflow/record action implementations.
 */

import {
  createWorkflow,
  updateWorkflow,
  listWorkflows,
  triggerWorkflow,
  detectProactiveSuggestion,
  type EntityContext,
} from "./workflow.js";
import {
  createRecord,
  updateRecord,
  runReport,
  searchRecords,
  type CopilotContext,
} from "./records.js";

// ── Intent detection ──────────────────────────────────────────────────────────

export type ActionIntent =
  | { type: "create_workflow"; intent: string }
  | { type: "update_workflow"; idOrName: string; changes: string }
  | { type: "list_workflows" }
  | { type: "trigger_workflow"; workflowId: string; payload: Record<string, unknown> }
  | { type: "create_record"; entityType: string; input: string }
  | { type: "update_record"; entityType: string; recordId: string | null; input: string }
  | { type: "run_report"; nameOrDescription: string }
  | { type: "search_records"; query: string; entityTypes?: string[] }
  | { type: "none" };

/**
 * Analyses the last user message and returns the detected action intent.
 * Returns { type: "none" } when the message is a plain conversational query.
 */
export function detectIntent(message: string): ActionIntent {
  const text = message.toLowerCase().trim();

  // ── Workflow intents ───────────────────────────────────────────────────────

  // "list my workflows" / "show workflows" / "what workflows do I have"
  if (/\b(list|show|display|what)\b.{0,30}\bworkflows?\b/.test(text) ||
      /\bworkflows?\b.{0,20}\b(list|show|all|my)\b/.test(text)) {
    return { type: "list_workflows" };
  }

  // "trigger workflow <id/name>" / "run workflow <id/name>" / "execute workflow <id/name>"
  const triggerMatch = message.match(
    /\b(?:trigger|run|execute|fire|start)\b.{0,20}\bworkflow\b\s+["']?([a-zA-Z0-9 _-]{2,80})["']?/i,
  );
  if (triggerMatch?.[1]) {
    return {
      type: "trigger_workflow",
      workflowId: triggerMatch[1].trim(),
      payload: {},
    };
  }

  // "update workflow <name>" / "change workflow <name>" / "modify workflow <name>"
  const updateWfMatch = message.match(
    /\b(?:update|change|modify|rename|edit|activate|pause|disable|enable)\b.{0,20}\bworkflow\b\s+["']?([a-zA-Z0-9 _-]{2,80})["']?/i,
  );
  if (updateWfMatch?.[1]) {
    return {
      type: "update_workflow",
      idOrName: updateWfMatch[1].trim(),
      changes: message,
    };
  }

  // "create a workflow" / "build a workflow" / "set up an automation" / "automate when..."
  if (/\b(create|build|set\s+up|make|add|define)\b.{0,30}\b(workflow|automation|rule|trigger)\b/.test(text) ||
      /\bautomate\b.{0,60}\b(when|if|every)\b/.test(text) ||
      /\bwhen\b.{0,80}\b(notify|send|create\s+a?\s+task|update|email)\b/.test(text)) {
    return { type: "create_workflow", intent: message };
  }

  // ── Record intents ─────────────────────────────────────────────────────────

  // "run report <name>" / "show me the <name> report"
  const reportMatch = message.match(
    /\b(?:run|generate|show|get|execute)\b.{0,20}\breport\b\s+["']?([^"'\n]{2,80})["']?/i,
  ) ?? message.match(/\bshow\s+me\s+(?:the\s+)?["']?([^"'\n]{2,60})["']?\s+report\b/i);
  if (reportMatch?.[1]) {
    return { type: "run_report", nameOrDescription: reportMatch[1].trim() };
  }

  // "search for <query>" / "find <query>" / "look up <query>"
  const searchMatch = message.match(
    /\b(?:search|find|look\s+up|lookup|query)\b\s+(?:for\s+)?["']?([^"'\n]{2,120})["']?/i,
  );
  if (searchMatch?.[1]) {
    return { type: "search_records", query: searchMatch[1].trim() };
  }

  // "create a lead/opportunity/ticket/task/deal/account/contact/invoice/order/quote/campaign for ..."
  const createRecordMatch = message.match(
    /\b(?:create|add|new|register|log|open)\b.{0,25}\b(lead|opportunity|deal|ticket|task|contact|account|invoice|order|quote|quotation|campaign|vendor)\b/i,
  );
  if (createRecordMatch?.[1]) {
    const raw = createRecordMatch[1].toLowerCase();
    // Normalise aliases
    const entityType = raw === "quotation" ? "quote" : raw;
    return {
      type: "create_record",
      entityType,
      input: message,
    };
  }

  // "update the <entity> / set <field> to <value>"
  const updateRecordMatch = message.match(
    /\b(?:update|set|change|mark)\b.{0,30}\b(lead|opportunity|deal|ticket|task|contact|account|invoice|order|quote|campaign)\b/i,
  );
  if (updateRecordMatch?.[1]) {
    // recordId will be resolved from entity context by the caller
    return {
      type: "update_record",
      entityType: updateRecordMatch[1].toLowerCase(),
      recordId: null,
      input: message,
    };
  }

  return { type: "none" };
}

// ── Dispatcher ────────────────────────────────────────────────────────────────

export interface DispatchResult {
  /** Whether an action was executed (false = plain chat, no action taken) */
  actionExecuted: boolean;
  /** Markdown-formatted result to inject into the AI context or return directly */
  resultBlock: string;
  /** Whether the result should be returned directly to the user (true) or injected as context (false) */
  directResponse: boolean;
}

/**
 * Dispatches a detected intent to the appropriate action handler.
 * Returns a DispatchResult that the chat route uses to either:
 *  - inject the result as additional context before the AI stream, or
 *  - return the result directly without calling the AI at all.
 */
export async function dispatch(
  intent: ActionIntent,
  ctx: CopilotContext,
  entityContext?: Record<string, unknown>,
  priorAssistantContent?: string,
): Promise<DispatchResult> {
  const noAction: DispatchResult = { actionExecuted: false, resultBlock: "", directResponse: false };

  switch (intent.type) {
    // ── Workflow actions ─────────────────────────────────────────────────────

    case "list_workflows": {
      const result = await listWorkflows(ctx);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: result.data.formattedSummary,
        directResponse: true,
      };
    }

    case "create_workflow": {
      const result = await createWorkflow(ctx, intent.intent);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: result.data.confirmationMessage,
        directResponse: true,
      };
    }

    case "update_workflow": {
      const result = await updateWorkflow(ctx, intent.idOrName, intent.changes);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: result.data.confirmationMessage,
        directResponse: true,
      };
    }

    case "trigger_workflow": {
      const result = await triggerWorkflow(ctx, intent.workflowId, intent.payload);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: `✅ ${result.data.message}`,
        directResponse: true,
      };
    }

    // ── Record actions ───────────────────────────────────────────────────────

    case "create_record": {
      const result = await createRecord(ctx, intent.entityType, intent.input, priorAssistantContent, entityContext);
      if (!result.ok) {
        const err = result.error;
        if (err.type === "missing_fields") {
          return { actionExecuted: true, resultBlock: err.message, directResponse: true };
        }
        return { actionExecuted: true, resultBlock: `⚠️ ${err.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: result.data.confirmationMessage,
        directResponse: true,
      };
    }

    case "update_record": {
      // Try to resolve recordId from entity context if not provided
      let recordId = intent.recordId;
      if (!recordId && entityContext?.["entityId"]) {
        recordId = entityContext["entityId"] as string;
      }
      const result = await updateRecord(ctx, intent.entityType, recordId, intent.input);
      if (!result.ok) {
        const err = result.error;
        if (err.type === "ambiguous_record") {
          return { actionExecuted: true, resultBlock: err.message, directResponse: true };
        }
        return { actionExecuted: true, resultBlock: `⚠️ ${err.message}`, directResponse: true };
      }
      return {
        actionExecuted: true,
        resultBlock: result.data.confirmationMessage,
        directResponse: true,
      };
    }

    case "run_report": {
      const result = await runReport(ctx, intent.nameOrDescription);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      const data = result.data;
      const preview = JSON.stringify(data.data, null, 2).slice(0, 1000);
      return {
        actionExecuted: true,
        resultBlock: `**${data.reportName}** (generated ${data.generatedAt})\n\`\`\`json\n${preview}\n\`\`\``,
        directResponse: true,
      };
    }

    case "search_records": {
      const result = await searchRecords(ctx, intent.query, intent.entityTypes);
      if (!result.ok) {
        return { actionExecuted: true, resultBlock: `⚠️ ${result.error.message}`, directResponse: true };
      }
      const items = result.data;
      if (items.length === 0) {
        return { actionExecuted: true, resultBlock: `No results found for "${intent.query}".`, directResponse: true };
      }
      const lines = items
        .slice(0, 10)
        .map((r, i) => `${i + 1}. [${r.title}](${r.link}) *(${r.entityType})*${r.snippet ? ` — ${r.snippet}` : ""}`);
      return {
        actionExecuted: true,
        resultBlock: `**Search results for "${intent.query}"**\n\n${lines.join("\n")}`,
        directResponse: true,
      };
    }

    default:
      return noAction;
  }
}

// ── Proactive suggestion builder ──────────────────────────────────────────────

/**
 * Checks the entity context for stalled deals, overdue invoices, or inactive leads
 * and returns a suggestion block to append to the AI system prompt.
 * Returns empty string if no suggestion applies.
 */
export function buildProactiveSuggestionBlock(
  entityContext: Record<string, unknown> | null,
): string {
  if (!entityContext) return "";

  const record = entityContext["record"] as Record<string, unknown> | undefined;
  if (!record) return "";

  const entityType = entityContext["entityType"] as string | undefined;

  // Compute lastActivityDays from updatedAt / lastActivityAt
  let lastActivityDays: number | undefined;
  const lastActivity = (record["lastActivityAt"] ?? record["updatedAt"]) as string | undefined;
  if (lastActivity) {
    const diffMs = Date.now() - new Date(lastActivity).getTime();
    lastActivityDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }

  // Compute daysOverdue from dueDate / paymentDueDate
  let isOverdue = false;
  let daysOverdue = 0;
  const dueDate = (record["dueDate"] ?? record["paymentDueDate"] ?? record["due_date"]) as string | undefined;
  if (dueDate) {
    const diffMs = Date.now() - new Date(dueDate).getTime();
    if (diffMs > 0) {
      isOverdue = true;
      daysOverdue = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    }
  }

  const ctx: EntityContext = {
    entityType,
    lastActivityDays,
    isOverdue,
    daysOverdue,
    status: record["status"] as string | undefined,
  };

  const suggestion = detectProactiveSuggestion(ctx);
  if (!suggestion) return "";

  return `\n\n## PROACTIVE SUGGESTION\n${suggestion.offerMessage}\n_Suggested workflow: "${suggestion.suggestedName}"_\n`;
}

// ── Exported helpers ──────────────────────────────────────────────────────────

export { detectProactiveSuggestion };
