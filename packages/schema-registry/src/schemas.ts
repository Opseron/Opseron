import { SchemaRegistry, type JSONSchema } from './registry.js';

export const defaultRegistry = new SchemaRegistry();

/** Base schema — all domain events must have id + tenantId */
const base: JSONSchema = {
  type: 'object',
  required: ['id', 'tenantId'],
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    tenantId: { type: 'string' },
  },
};

const topicSchemas: Record<string, JSONSchema> = {
  leads: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      score: { type: 'number' },
      territory: { type: 'string' },
    },
  },
  opportunities: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      stage: { type: 'string' },
      amount: { type: 'number' },
    },
  },
  quotes: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      amount: { type: 'number' },
    },
  },
  orders: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
    },
  },
  invoices: {
    ...base,
    required: ['id', 'tenantId', 'amount'],
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      amount: { type: 'number' },
    },
  },
  payments: {
    ...base,
    required: ['id', 'tenantId', 'invoiceId', 'amount', 'currency'],
    properties: {
      ...base.properties as object,
      invoiceId: { type: 'string' },
      amount: { type: 'number' },
      currency: { type: 'string' },
    },
  },
  inventory: {
    ...base,
    required: ['id', 'tenantId', 'itemId', 'quantity'],
    properties: {
      ...base.properties as object,
      itemId: { type: 'string' },
      quantity: { type: 'number' },
    },
  },
  'work-orders': {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
    },
  },
  tickets: {
    ...base,
    required: ['id', 'tenantId', 'title'],
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      title: { type: 'string' },
    },
  },
  contracts: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
      expiryDate: { type: 'string' },
    },
  },
  campaigns: {
    ...base,
    properties: {
      ...base.properties as object,
      status: { type: 'string' },
    },
  },
  'hr-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: {
      ...base.properties as object,
      eventType: { type: 'string' },
    },
  },
  'finance-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: {
      ...base.properties as object,
      eventType: { type: 'string' },
    },
  },
  'crm-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, entityType: { type: 'string' }, entityId: { type: 'string' } },
  },
  'presales-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, engagementId: { type: 'string' } },
  },
  'procurement-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' } },
  },
  'mrp-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, workOrderId: { type: 'string' } },
  },
  'commerce-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, orderId: { type: 'string' } },
  },
  'vendor-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, vendorId: { type: 'string' } },
  },
  'project-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, projectId: { type: 'string' } },
  },
  'ticket-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' }, ticketId: { type: 'string' } },
  },
  'service-events': {
    ...base,
    required: ['id', 'tenantId', 'eventType'],
    properties: { ...base.properties as object, eventType: { type: 'string' } },
  },
};

for (const [topic, schema] of Object.entries(topicSchemas)) {
  defaultRegistry.register(topic, schema);
}
