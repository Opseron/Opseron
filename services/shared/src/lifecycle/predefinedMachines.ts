import { StateMachine, type StateMachineConfig } from './StateMachine.js';
import { internalAuthHeaders } from '../middleware/requireInternalToken.js';

function createDefaultAuditHooks(entityType: string): StateMachineConfig['hooks'] {
  return {
    onTransition: async (from, to, context) => {
      try {
        const url = process.env['AUTH_SERVICE_URL'] ?? 'http://localhost:3001';
        await fetch(`${url}/internal/audit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...internalAuthHeaders() },
          body: JSON.stringify({
            tenantId: context.tenantId,
            userId: context.userId,
            action: `${entityType}.transition`,
            resource: entityType,
            resourceId: context.metadata?.entityId ?? null,
            serviceName: process.env['SERVICE_NAME'] ?? 'lifecycle-service',
            outcome: 'success',
            ipAddress: 'internal',
            metadata: { from, to, ...context.metadata },
          }),
        });
      } catch {
        // Best-effort audit — a failing audit POST must not break the transition.
      }
    },
  };
}

const LEAD_CONFIG: StateMachineConfig = {
  states: ['new', 'contacted', 'qualified', 'unqualified', 'converted'],
  transitions: [
    { from: 'new', to: 'contacted', label: 'Contact', requiredPermission: 'leads:update' },
    { from: 'contacted', to: 'qualified', label: 'Qualify', requiredPermission: 'leads:qualify' },
    { from: 'contacted', to: 'unqualified', label: 'Disqualify', requiredPermission: 'leads:update' },
    { from: 'qualified', to: 'converted', label: 'Convert to Opportunity', requiredPermission: 'leads:convert' },
    { from: ['new', 'contacted', 'unqualified'], to: 'new', label: 'Reset' },
    { from: 'qualified', to: 'unqualified', label: 'Demote', requiredPermission: 'leads:update' },
  ],
  hooks: createDefaultAuditHooks('lead'),
};

const TICKET_CONFIG: StateMachineConfig = {
  states: ['new', 'open', 'in_progress', 'resolved', 'closed', 'reopened'],
  transitions: [
    { from: 'new', to: 'open', label: 'Open', requiredPermission: 'tickets:update' },
    { from: 'open', to: 'in_progress', label: 'Start Progress', requiredPermission: 'tickets:update' },
    { from: 'in_progress', to: 'resolved', label: 'Resolve', requiredPermission: 'tickets:resolve' },
    { from: 'resolved', to: 'closed', label: 'Close', requiredPermission: 'tickets:close' },
    { from: 'closed', to: 'reopened', label: 'Reopen', requiredPermission: 'tickets:update' },
    { from: 'reopened', to: 'in_progress', label: 'Start Progress', requiredPermission: 'tickets:update' },
    { from: ['open', 'in_progress'], to: 'open', label: 'Reclassify' },
  ],
  hooks: createDefaultAuditHooks('ticket'),
};

const QUOTATION_CONFIG: StateMachineConfig = {
  states: ['draft', 'sent', 'negotiation', 'accepted', 'rejected', 'expired', 'revised'],
  transitions: [
    { from: 'draft', to: 'sent', label: 'Send to Customer', requiredPermission: 'quotations:send' },
    { from: 'sent', to: 'negotiation', label: 'Enter Negotiation', requiredPermission: 'quotations:update' },
    { from: 'sent', to: 'rejected', label: 'Reject', requiredPermission: 'quotations:update' },
    { from: 'negotiation', to: 'accepted', label: 'Accept', requiredPermission: 'quotations:approve' },
    { from: 'negotiation', to: 'rejected', label: 'Reject', requiredPermission: 'quotations:update' },
    { from: 'negotiation', to: 'revised', label: 'Create Revision', requiredPermission: 'quotations:update' },
    { from: ['draft', 'sent', 'negotiation', 'rejected'], to: 'expired', label: 'Expire' },
    { from: 'revised', to: 'sent', label: 'Send Revision', requiredPermission: 'quotations:send' },
  ],
  hooks: createDefaultAuditHooks('quotation'),
};

const ORDER_CONFIG: StateMachineConfig = {
  states: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'],
  transitions: [
    { from: 'pending', to: 'confirmed', label: 'Confirm', requiredPermission: 'orders:confirm' },
    { from: 'confirmed', to: 'processing', label: 'Start Processing', requiredPermission: 'orders:update' },
    { from: 'processing', to: 'shipped', label: 'Ship', requiredPermission: 'orders:ship' },
    { from: 'shipped', to: 'delivered', label: 'Deliver', requiredPermission: 'orders:update' },
    { from: ['pending', 'confirmed'], to: 'cancelled', label: 'Cancel', requiredPermission: 'orders:cancel' },
    { from: 'delivered', to: 'returned', label: 'Return', requiredPermission: 'orders:return' },
  ],
  hooks: createDefaultAuditHooks('order'),
};

const PROJECT_CONFIG: StateMachineConfig = {
  states: ['planning', 'in_progress', 'on_hold', 'completed', 'cancelled'],
  transitions: [
    { from: 'planning', to: 'in_progress', label: 'Start Project', requiredPermission: 'projects:update' },
    { from: 'in_progress', to: 'on_hold', label: 'Put on Hold', requiredPermission: 'projects:update' },
    { from: 'on_hold', to: 'in_progress', label: 'Resume', requiredPermission: 'projects:update' },
    { from: 'in_progress', to: 'completed', label: 'Complete', requiredPermission: 'projects:complete' },
    { from: ['planning', 'in_progress'], to: 'cancelled', label: 'Cancel', requiredPermission: 'projects:cancel' },
  ],
  hooks: createDefaultAuditHooks('project'),
};

const CAMPAIGN_CONFIG: StateMachineConfig = {
  states: ['draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled'],
  transitions: [
    { from: 'draft', to: 'scheduled', label: 'Schedule', requiredPermission: 'campaigns:update' },
    { from: 'scheduled', to: 'active', label: 'Activate', requiredPermission: 'campaigns:activate' },
    { from: 'active', to: 'paused', label: 'Pause', requiredPermission: 'campaigns:update' },
    { from: 'paused', to: 'active', label: 'Resume', requiredPermission: 'campaigns:update' },
    { from: 'active', to: 'completed', label: 'Complete', requiredPermission: 'campaigns:update' },
    { from: ['draft', 'scheduled', 'paused'], to: 'cancelled', label: 'Cancel', requiredPermission: 'campaigns:cancel' },
  ],
  hooks: createDefaultAuditHooks('campaign'),
};

const INVOICE_CONFIG: StateMachineConfig = {
  states: ['draft', 'sent', 'overdue', 'paid', 'partially_paid', 'cancelled', 'written_off'],
  transitions: [
    { from: 'draft', to: 'sent', label: 'Send', requiredPermission: 'invoices:send' },
    { from: 'sent', to: 'overdue', label: 'Mark Overdue' },
    { from: 'sent', to: 'partially_paid', label: 'Partial Payment', requiredPermission: 'invoices:payment' },
    { from: 'sent', to: 'paid', label: 'Mark Paid', requiredPermission: 'invoices:payment' },
    { from: 'partially_paid', to: 'paid', label: 'Settle', requiredPermission: 'invoices:payment' },
    { from: 'overdue', to: 'paid', label: 'Mark Paid', requiredPermission: 'invoices:payment' },
    { from: 'overdue', to: 'written_off', label: 'Write Off', requiredPermission: 'invoices:write-off' },
    { from: ['draft', 'sent'], to: 'cancelled', label: 'Cancel', requiredPermission: 'invoices:cancel' },
  ],
  hooks: createDefaultAuditHooks('invoice'),
};

const EMPLOYEE_CONFIG: StateMachineConfig = {
  states: ['active', 'on_leave', 'suspended', 'terminated'],
  transitions: [
    { from: 'active', to: 'on_leave', label: 'Go on Leave', requiredPermission: 'hr:update' },
    { from: 'on_leave', to: 'active', label: 'Return from Leave', requiredPermission: 'hr:update' },
    { from: 'active', to: 'suspended', label: 'Suspend', requiredPermission: 'hr:suspend' },
    { from: 'suspended', to: 'active', label: 'Reinstate', requiredPermission: 'hr:update' },
    { from: ['active', 'on_leave', 'suspended'], to: 'terminated', label: 'Terminate', requiredPermission: 'hr:terminate' },
  ],
  hooks: createDefaultAuditHooks('employee'),
};

const ARTICLE_CONFIG: StateMachineConfig = {
  states: ['draft', 'published', 'archived'],
  transitions: [
    { from: 'draft', to: 'published', label: 'Publish', requiredPermission: 'knowledge:publish' },
    { from: 'published', to: 'archived', label: 'Archive', requiredPermission: 'knowledge:archive' },
    { from: 'archived', to: 'draft', label: 'Unarchive', requiredPermission: 'knowledge:update' },
  ],
  hooks: createDefaultAuditHooks('article'),
};

const PRODUCT_CONFIG: StateMachineConfig = {
  states: ['draft', 'active', 'discontinued', 'archived'],
  transitions: [
    { from: 'draft', to: 'active', label: 'Activate', requiredPermission: 'catalog:update' },
    { from: 'active', to: 'discontinued', label: 'Discontinue', requiredPermission: 'catalog:update' },
    { from: 'discontinued', to: 'archived', label: 'Archive', requiredPermission: 'catalog:archive' },
    { from: 'archived', to: 'draft', label: 'Restore', requiredPermission: 'catalog:update' },
  ],
  hooks: createDefaultAuditHooks('product'),
};

export const LEAD_STATES = new StateMachine('lead', LEAD_CONFIG);
export const TICKET_STATES = new StateMachine('ticket', TICKET_CONFIG);
export const QUOTATION_STATES = new StateMachine('quotation', QUOTATION_CONFIG);
export const ORDER_STATES = new StateMachine('order', ORDER_CONFIG);
export const PROJECT_STATES = new StateMachine('project', PROJECT_CONFIG);
export const CAMPAIGN_STATES = new StateMachine('campaign', CAMPAIGN_CONFIG);
export const INVOICE_STATES = new StateMachine('invoice', INVOICE_CONFIG);
export const EMPLOYEE_STATES = new StateMachine('employee', EMPLOYEE_CONFIG);
export const ARTICLE_STATES = new StateMachine('article', ARTICLE_CONFIG);
export const PRODUCT_STATES = new StateMachine('product', PRODUCT_CONFIG);

export const STATE_MACHINES: Record<string, StateMachine> = {
  lead: LEAD_STATES,
  ticket: TICKET_STATES,
  quotation: QUOTATION_STATES,
  order: ORDER_STATES,
  project: PROJECT_STATES,
  campaign: CAMPAIGN_STATES,
  invoice: INVOICE_STATES,
  employee: EMPLOYEE_STATES,
  article: ARTICLE_STATES,
  product: PRODUCT_STATES,
};
