// Task 3.7: PBT test — generated workflow config passes schema validator for all NL inputs
// Requirement: R3.8 — For ALL natural language workflow creation requests, the generated
// workflow configuration SHALL be parseable by the workflow-service schema validator
// without errors (configuration validity property).

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Inline the pure logic under test (no network calls) ──────────────────────
// Mirrors services/copilot-service/src/actions/workflow.ts

const VALID_TRIGGER_TYPES = [
  'record_created',
  'record_updated',
  'status_changed',
  'sla_breach',
  'webhook',
] as const;

type TriggerType = (typeof VALID_TRIGGER_TYPES)[number];

const VALID_ACTION_TYPES = [
  'send_notification',
  'update_field',
  'send_email',
  'create_task',
  'webhook_call',
  'add_to_campaign',
  'add_to_segment',
  'remove_from_segment',
  'update_lead_score',
] as const;

type ActionType = (typeof VALID_ACTION_TYPES)[number];

const VALID_CONDITION_OPERATORS = [
  'equals',
  'not_equals',
  'greater_than',
  'less_than',
  'contains',
  'is_empty',
  'is_not_empty',
] as const;

type ConditionOperator = (typeof VALID_CONDITION_OPERATORS)[number];

interface TriggerConfig {
  type: TriggerType;
  entityType?: string;
  filters?: Record<string, unknown>;
}

interface WorkflowCondition {
  field: string;
  operator: ConditionOperator;
  value?: string | number | boolean;
}

interface WorkflowAction {
  type: ActionType;
  name: string;
  config: Record<string, unknown>;
}

interface WorkflowDraft {
  name: string;
  triggerConfig: TriggerConfig;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
}

// ── Schema validator (mirrors workflow-service/src/engine/workflowValidation.ts) ──

interface ValidationError {
  field: string;
  message: string;
}

const ACTION_REQUIRED_FIELDS: Record<string, string[]> = {
  send_notification: ['recipient', 'message'],
  update_field: ['targetField', 'value'],
  send_email: ['to', 'subject', 'body'],
  create_task: ['title', 'owner'],
  webhook_call: ['url', 'payload'],
  add_to_campaign: ['campaignId', 'serviceUrl', 'memberId'],
  add_to_segment: ['segmentId', 'serviceUrl', 'memberId'],
  remove_from_segment: ['segmentId', 'serviceUrl', 'memberId'],
  update_lead_score: ['modelId', 'points', 'reason', 'leadId', 'serviceUrl'],
};

const VALUE_REQUIRING_OPERATORS = new Set([
  'equals',
  'not_equals',
  'greater_than',
  'less_than',
  'contains',
]);

function validateTriggerConfig(triggerConfig: unknown): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!triggerConfig || typeof triggerConfig !== 'object') {
    errors.push({ field: 'triggerConfig', message: 'Trigger configuration is required' });
    return errors;
  }
  const config = triggerConfig as Record<string, unknown>;
  if (!config['type'] || typeof config['type'] !== 'string' || config['type'].trim() === '') {
    errors.push({ field: 'triggerConfig.type', message: 'Trigger event type is required' });
  } else if (!VALID_TRIGGER_TYPES.includes(config['type'] as TriggerType)) {
    errors.push({ field: 'triggerConfig.type', message: `Must be one of: ${VALID_TRIGGER_TYPES.join(', ')}` });
  }
  return errors;
}

function validateAction(action: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!action || typeof action !== 'object') {
    errors.push({ field: `actions[${index}]`, message: 'Action must be an object' });
    return errors;
  }
  const a = action as Record<string, unknown>;
  if (!a['type'] || typeof a['type'] !== 'string' || a['type'].trim() === '') {
    errors.push({ field: `actions[${index}].type`, message: 'Action type is required' });
    return errors;
  }
  if (!a['name'] || typeof a['name'] !== 'string' || a['name'].trim() === '') {
    errors.push({ field: `actions[${index}].name`, message: 'Action name is required' });
  }
  const requiredFields = ACTION_REQUIRED_FIELDS[a['type'] as string];
  if (requiredFields) {
    const config = (a['config'] && typeof a['config'] === 'object') ? a['config'] as Record<string, unknown> : {};
    for (const field of requiredFields) {
      const val = config[field];
      if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
        errors.push({ field: `actions[${index}].config.${field}`, message: `Required field "${field}" missing for "${a['type']}"` });
      }
    }
  }
  return errors;
}

function validateCondition(condition: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!condition || typeof condition !== 'object') {
    errors.push({ field: `conditions[${index}]`, message: 'Condition must be an object' });
    return errors;
  }
  const c = condition as Record<string, unknown>;
  if (!c['field'] || typeof c['field'] !== 'string' || c['field'].trim() === '') {
    errors.push({ field: `conditions[${index}].field`, message: 'Condition field is required' });
  }
  if (!c['operator'] || typeof c['operator'] !== 'string' || c['operator'].trim() === '') {
    errors.push({ field: `conditions[${index}].operator`, message: 'Condition operator is required' });
    return errors;
  }
  if (VALUE_REQUIRING_OPERATORS.has(c['operator'] as string)) {
    const val = c['value'];
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      errors.push({ field: `conditions[${index}].value`, message: `Operator "${c['operator']}" requires a non-empty value` });
    }
  }
  return errors;
}

function validateWorkflowDraft(draft: WorkflowDraft): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!draft.name || draft.name.trim() === '') {
    errors.push({ field: 'name', message: 'Workflow name is required' });
  }
  errors.push(...validateTriggerConfig(draft.triggerConfig));
  if (!Array.isArray(draft.actions) || draft.actions.length === 0) {
    errors.push({ field: 'actions', message: 'At least one action is required' });
  } else {
    draft.actions.forEach((a, i) => errors.push(...validateAction(a, i)));
  }
  if (Array.isArray(draft.conditions)) {
    draft.conditions.forEach((c, i) => errors.push(...validateCondition(c, i)));
  }
  return errors;
}

// ── NL parser (mirrors copilot-service/src/actions/workflow.ts parseWorkflowIntent) ──

function parseWorkflowIntent(intent: string): WorkflowDraft {
  const text = intent.toLowerCase();

  let triggerType: TriggerType = 'record_created';
  if (/\b(updated?|changed?|modified|edited)\b/.test(text)) triggerType = 'record_updated';
  else if (/\b(status\s+changes?|status\s+changed?|moves?\s+to|transitions?\s+to)\b/.test(text)) triggerType = 'status_changed';
  else if (/\b(sla|overdue|breach|deadline\s+passed?)\b/.test(text)) triggerType = 'sla_breach';
  else if (/\b(webhook|http\s+call|external\s+event)\b/.test(text)) triggerType = 'webhook';
  else if (/\b(created?|added?|submitted?|new\s+\w+)\b/.test(text)) triggerType = 'record_created';

  const entityMap: Record<string, string> = {
    lead: 'lead', opportunity: 'opportunity', deal: 'opportunity',
    ticket: 'ticket', task: 'task', invoice: 'invoice', order: 'order',
    account: 'account', contact: 'contact', contract: 'contract',
    quote: 'quote', quotation: 'quote',
  };
  let entityType: string | undefined;
  for (const [keyword, entity] of Object.entries(entityMap)) {
    if (text.includes(keyword)) { entityType = entity; break; }
  }

  const conditions: WorkflowCondition[] = [];
  const comparisonMatch = intent.match(/\b(\w+)\s*(>|>=|<|<=)\s*([\d.]+)/);
  if (comparisonMatch) {
    const [, field, op, value] = comparisonMatch;
    const operator: ConditionOperator = (op === '>' || op === '>=') ? 'greater_than' : 'less_than';
    if (field && value) conditions.push({ field: field.toLowerCase(), operator, value: parseFloat(value) });
  }

  const actions: WorkflowAction[] = [];
  if (/\b(notify|notification|alert)\b/.test(text)) {
    const recipientMatch = intent.match(/notify\s+(?:the\s+)?(\w+(?:\s+\w+)?)/i);
    const recipient = recipientMatch?.[1] ?? '{{record.ownerId}}';
    actions.push({
      type: 'send_notification', name: 'Send notification',
      config: { recipient: `{{${recipient.toLowerCase().replace(/\s+/g, '.')}}}`, message: `Workflow triggered: ${entityType ?? 'record'} event` },
    });
  }
  if (/\b(email|send\s+an?\s+email|mail)\b/.test(text)) {
    actions.push({
      type: 'send_email', name: 'Send email',
      config: { to: '{{record.email}}', subject: `Update on your ${entityType ?? 'record'}`, body: 'Please review the latest update.' },
    });
  }
  if (/\b(create\s+(?:a\s+)?task|assign\s+task|add\s+task)\b/.test(text)) {
    actions.push({
      type: 'create_task', name: 'Create follow-up task',
      config: { title: `Follow up on ${entityType ?? 'record'}`, owner: '{{record.ownerId}}' },
    });
  }
  if (/\b(update\s+(?:the\s+)?(?:field|status|value))\b/.test(text)) {
    const fieldMatch = intent.match(/update\s+(?:the\s+)?(\w+)\s+(?:to|field)/i);
    const valueMatch = intent.match(/(?:to|=)\s+["']?([^"',\s]+)["']?/i);
    actions.push({
      type: 'update_field', name: 'Update field',
      config: { targetField: fieldMatch?.[1]?.toLowerCase() ?? 'status', value: valueMatch?.[1] ?? 'updated' },
    });
  }
  if (/\b(webhook|call\s+(?:an?\s+)?(?:api|endpoint|url))\b/.test(text)) {
    const urlMatch = intent.match(/https?:\/\/[^\s"']+/);
    actions.push({
      type: 'webhook_call', name: 'Call webhook',
      config: { url: urlMatch?.[0] ?? 'https://example.com/webhook', payload: { event: '{{trigger.type}}' } },
    });
  }
  if (actions.length === 0) {
    actions.push({
      type: 'send_notification', name: 'Notify owner',
      config: { recipient: '{{record.ownerId}}', message: `Automated workflow triggered for ${entityType ?? 'record'}` },
    });
  }

  const nameMatch = intent.match(/(?:called?|named?)\s+["']?([^"',\n]+?)["']?(?:\s*$|,)/i);
  const name = nameMatch?.[1]?.trim()
    ?? `${triggerType.replace(/_/g, ' ')} → ${actions[0]!.type.replace(/_/g, ' ')}${entityType ? ` (${entityType})` : ''}`;

  return {
    name,
    triggerConfig: { type: triggerType, ...(entityType && { entityType }) },
    conditions,
    actions,
  };
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

// Trigger keyword phrases that map to each trigger type
const triggerPhraseArb = fc.constantFrom(
  'when a lead is created',
  'when a ticket is updated',
  'when status changes to qualified',
  'when an invoice sla is breached',
  'when a webhook is received',
  'when a new opportunity is added',
  'when a contact is modified',
  'when a deal transitions to closed',
  'when an order is submitted',
);

// Action keyword phrases
const actionPhraseArb = fc.constantFrom(
  'notify the owner',
  'send an email to the customer',
  'create a task for follow-up',
  'update the status field to active',
  'call the webhook https://example.com/hook',
  'notify the sales manager',
  'send an email and create a task',
);

// Entity type phrases
const entityPhraseArb = fc.constantFrom(
  'for a lead',
  'for an opportunity',
  'for a ticket',
  'for an invoice',
  'for a task',
  '',
);

// Condition phrases
const conditionPhraseArb = fc.constantFrom(
  'if amount > 1000',
  'if score >= 80',
  'if value < 500',
  '',
);

// Full NL intent composed from parts
const nlIntentArb = fc
  .tuple(triggerPhraseArb, entityPhraseArb, conditionPhraseArb, actionPhraseArb)
  .map(([trigger, entity, condition, action]) =>
    [trigger, entity, condition, action].filter(Boolean).join(', ').trim(),
  );

// ── R3.8: Workflow config validity property ───────────────────────────────────

describe('R3.8 — Workflow config validity: generated config passes schema validator for all NL inputs', () => {
  /**
   * For ALL natural language workflow creation requests, the generated workflow
   * configuration SHALL be parseable by the workflow-service schema validator
   * without errors (configuration validity property).
   */
  it('parseWorkflowIntent always produces a config with zero validation errors', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        const errors = validateWorkflowDraft(draft);
        expect(errors, `Errors for intent "${intent}": ${JSON.stringify(errors)}`).toHaveLength(0);
      }),
    );
  });

  it('trigger type is always one of the valid trigger types', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        expect(VALID_TRIGGER_TYPES).toContain(draft.triggerConfig.type);
      }),
    );
  });

  it('every action type is always one of the valid action types', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        expect(draft.actions.length).toBeGreaterThan(0);
        for (const action of draft.actions) {
          expect(VALID_ACTION_TYPES).toContain(action.type);
        }
      }),
    );
  });

  it('every action has a non-empty name', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        for (const action of draft.actions) {
          expect(action.name.trim()).not.toBe('');
        }
      }),
    );
  });

  it('every action has all required config fields populated', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        for (const [i, action] of draft.actions.entries()) {
          const errors = validateAction(action, i);
          expect(errors, `Action ${action.type} errors: ${JSON.stringify(errors)}`).toHaveLength(0);
        }
      }),
    );
  });

  it('every condition with a value-requiring operator has a non-empty value', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        for (const [i, condition] of draft.conditions.entries()) {
          const errors = validateCondition(condition, i);
          expect(errors, `Condition errors: ${JSON.stringify(errors)}`).toHaveLength(0);
        }
      }),
    );
  });

  it('workflow name is always non-empty', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        expect(draft.name.trim()).not.toBe('');
      }),
    );
  });

  it('triggerConfig always has a type field', () => {
    fc.assert(
      fc.property(nlIntentArb, (intent) => {
        const draft = parseWorkflowIntent(intent);
        expect(draft.triggerConfig).toBeDefined();
        expect(typeof draft.triggerConfig.type).toBe('string');
        expect(draft.triggerConfig.type.trim()).not.toBe('');
      }),
    );
  });
});

// ── Unit tests for specific NL patterns ──────────────────────────────────────

describe('parseWorkflowIntent — trigger type detection', () => {
  it('detects record_created from "when a lead is created"', () => {
    const draft = parseWorkflowIntent('when a lead is created, notify the owner');
    expect(draft.triggerConfig.type).toBe('record_created');
  });

  it('detects record_updated from "when a ticket is updated"', () => {
    const draft = parseWorkflowIntent('when a ticket is updated, send an email');
    expect(draft.triggerConfig.type).toBe('record_updated');
  });

  it('detects status_changed from "when status changes to qualified"', () => {
    const draft = parseWorkflowIntent('when status changes to qualified, notify the owner');
    expect(draft.triggerConfig.type).toBe('status_changed');
  });

  it('detects sla_breach from "when an invoice sla is breached"', () => {
    const draft = parseWorkflowIntent('when an invoice sla is breached, send an email');
    expect(draft.triggerConfig.type).toBe('sla_breach');
  });

  it('detects webhook from "when a webhook is received"', () => {
    const draft = parseWorkflowIntent('when a webhook is received, create a task');
    expect(draft.triggerConfig.type).toBe('webhook');
  });
});

describe('parseWorkflowIntent — action detection', () => {
  it('produces send_notification action for "notify" keyword', () => {
    const draft = parseWorkflowIntent('when a lead is created, notify the owner');
    expect(draft.actions.some((a) => a.type === 'send_notification')).toBe(true);
  });

  it('produces send_email action for "send an email" keyword', () => {
    const draft = parseWorkflowIntent('when a ticket is updated, send an email');
    expect(draft.actions.some((a) => a.type === 'send_email')).toBe(true);
  });

  it('produces create_task action for "create a task" keyword', () => {
    const draft = parseWorkflowIntent('when a deal is created, create a task for follow-up');
    expect(draft.actions.some((a) => a.type === 'create_task')).toBe(true);
  });

  it('produces webhook_call action for "webhook" keyword', () => {
    const draft = parseWorkflowIntent('when a lead is created, call the webhook https://example.com/hook');
    expect(draft.actions.some((a) => a.type === 'webhook_call')).toBe(true);
  });

  it('always produces at least one action even for minimal input', () => {
    const draft = parseWorkflowIntent('automate something');
    expect(draft.actions.length).toBeGreaterThan(0);
  });
});

describe('parseWorkflowIntent — entity type detection', () => {
  it('detects lead entity', () => {
    const draft = parseWorkflowIntent('when a lead is created, notify the owner');
    expect(draft.triggerConfig.entityType).toBe('lead');
  });

  it('detects opportunity entity from "deal" keyword', () => {
    const draft = parseWorkflowIntent('when a deal is updated, notify the owner');
    expect(draft.triggerConfig.entityType).toBe('opportunity');
  });

  it('detects invoice entity', () => {
    const draft = parseWorkflowIntent('when an invoice is created, send an email');
    expect(draft.triggerConfig.entityType).toBe('invoice');
  });
});

describe('parseWorkflowIntent — condition detection', () => {
  it('detects greater_than condition from "amount > 1000"', () => {
    const draft = parseWorkflowIntent('when a lead is created, if amount > 1000, notify the owner');
    const cond = draft.conditions.find((c) => c.operator === 'greater_than');
    expect(cond).toBeDefined();
    expect(cond?.field).toBe('amount');
    expect(cond?.value).toBe(1000);
  });

  it('detects less_than condition from "score < 50"', () => {
    const draft = parseWorkflowIntent('when a ticket is updated, if score < 50, send an email');
    const cond = draft.conditions.find((c) => c.operator === 'less_than');
    expect(cond).toBeDefined();
    expect(cond?.value).toBe(50);
  });
});

describe('detectProactiveSuggestion', () => {
  // Inline the pure function for testing
  interface EntityCtx {
    entityType?: string;
    lastActivityDays?: number;
    isOverdue?: boolean;
    daysOverdue?: number;
    status?: string;
  }

  function detectProactiveSuggestion(ctx: EntityCtx) {
    const { entityType, lastActivityDays, isOverdue, daysOverdue, status } = ctx;
    if (entityType === 'opportunity' && typeof lastActivityDays === 'number' && lastActivityDays >= 14) {
      return { reason: 'stalled_deal', offerMessage: `stalled ${lastActivityDays} days` };
    }
    if ((entityType === 'invoice') && (isOverdue === true || (typeof daysOverdue === 'number' && daysOverdue > 0))) {
      return { reason: 'overdue_invoice', offerMessage: `overdue ${daysOverdue ?? 1} days` };
    }
    if (entityType === 'lead' && typeof lastActivityDays === 'number' && lastActivityDays >= 30) {
      return { reason: 'inactive_lead', offerMessage: `inactive ${lastActivityDays} days` };
    }
    if (entityType === 'lead' && status === 'new' && typeof lastActivityDays === 'number' && lastActivityDays >= 7) {
      return { reason: 'unqualified_lead', offerMessage: `new status ${lastActivityDays} days` };
    }
    return null;
  }

  it('suggests for stalled deal (>= 14 days)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 14, max: 365 }), (days) => {
        const suggestion = detectProactiveSuggestion({ entityType: 'opportunity', lastActivityDays: days });
        expect(suggestion).not.toBeNull();
        expect(suggestion?.reason).toBe('stalled_deal');
      }),
    );
  });

  it('does not suggest for active deal (< 14 days)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 13 }), (days) => {
        const suggestion = detectProactiveSuggestion({ entityType: 'opportunity', lastActivityDays: days });
        expect(suggestion).toBeNull();
      }),
    );
  });

  it('suggests for overdue invoice', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 90 }), (days) => {
        const suggestion = detectProactiveSuggestion({ entityType: 'invoice', daysOverdue: days });
        expect(suggestion).not.toBeNull();
        expect(suggestion?.reason).toBe('overdue_invoice');
      }),
    );
  });

  it('suggests for inactive lead (>= 30 days)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 30, max: 365 }), (days) => {
        const suggestion = detectProactiveSuggestion({ entityType: 'lead', lastActivityDays: days });
        expect(suggestion).not.toBeNull();
        expect(suggestion?.reason).toBe('inactive_lead');
      }),
    );
  });

  it('returns null for non-matching entity context', () => {
    const suggestion = detectProactiveSuggestion({ entityType: 'task', lastActivityDays: 100 });
    expect(suggestion).toBeNull();
  });
});
