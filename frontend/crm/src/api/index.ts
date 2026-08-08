/**
 * CRM API functions — use customFetch from @workspace/api-client-react.
 * Prefer importing hooks from src/hooks/index.ts for React components.
 */
import { customFetch } from "@workspace/api-client-react";

// ─── Accounts ─────────────────────────────────────────────────────────────────

export const fetchAccounts = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/crm/accounts${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchAccount = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}`);

export const createAccount = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/accounts", { method: "POST", body: JSON.stringify(data) });

export const updateAccount = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/accounts/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteAccount = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}`, { method: "DELETE" });

export const fetchAccountHealthScore = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}/health-score`);

export const computeAccountHealth = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}/compute-health`, { method: "POST" });

export const fetchAccountMetrics = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}/metrics`);

export const fetchAccountContacts = (id: string) =>
  customFetch<unknown>(`/api/crm/accounts/${id}/contacts`);

export const fetchAccountTimeline = (id: string) =>
  customFetch<unknown>(`/api/collab/graph/timeline/customer/${id}`);

export const fetchAccountFiles = (id: string) =>
  customFetch<unknown>(`/api/files?entityType=account&entityId=${id}`);

// ─── Contacts ─────────────────────────────────────────────────────────────────

export const fetchContacts = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/crm/contacts${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchContact = (id: string) =>
  customFetch<unknown>(`/api/crm/contacts/${id}`);

export const createContact = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/contacts", { method: "POST", body: JSON.stringify(data) });

export const updateContact = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/contacts/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteContact = (id: string) =>
  customFetch<unknown>(`/api/crm/contacts/${id}`, { method: "DELETE" });

export const fetchContactEngagement = (id: string) =>
  customFetch<unknown>(`/api/crm/contacts/${id}/engagement`);

export const fetchContactFiles = (id: string) =>
  customFetch<unknown>(`/api/files?entityType=contact&entityId=${id}`);

// ─── Activities ───────────────────────────────────────────────────────────────

export const fetchActivities = (params: { entityType: string; entityId: string }) =>
  customFetch<unknown>(`/api/crm/activities?entityType=${params.entityType}&entityId=${params.entityId}`);

export const createActivity = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/activities", { method: "POST", body: JSON.stringify(data) });

export const updateActivity = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/activities/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteActivity = (id: string) =>
  customFetch<unknown>(`/api/crm/activities/${id}`, { method: "DELETE" });

// ─── Pipeline ─────────────────────────────────────────────────────────────────

export const fetchPipeline = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/leads/opportunities${params ? `?${new URLSearchParams(params)}` : ""}`);

export const updateOpportunityStage = (id: string, stage: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) });

// ─── Territories ──────────────────────────────────────────────────────────────

export const fetchTerritories = () =>
  customFetch<unknown>("/api/crm/territories");

export const createTerritory = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/territories", { method: "POST", body: JSON.stringify(data) });

export const updateTerritory = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/territories/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteTerritory = (id: string) =>
  customFetch<unknown>(`/api/crm/territories/${id}`, { method: "DELETE" });

// ─── Playbooks ────────────────────────────────────────────────────────────────

export const fetchPlaybooks = () =>
  customFetch<unknown>("/api/crm/playbooks");

export const createPlaybook = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/playbooks", { method: "POST", body: JSON.stringify(data) });

export const updatePlaybook = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/playbooks/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deletePlaybook = (id: string) =>
  customFetch<unknown>(`/api/crm/playbooks/${id}`, { method: "DELETE" });

export const triggerPlaybook = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/internal/playbooks/trigger", { method: "POST", body: JSON.stringify(data) });

// ─── NPS ──────────────────────────────────────────────────────────────────────

export const fetchNpsSummary = () =>
  customFetch<unknown>("/api/crm/nps-surveys/summary");

export const fetchNpsSurveys = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/crm/nps-surveys${params ? `?${new URLSearchParams(params)}` : ""}`);

export const sendNpsSurvey = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/nps-surveys", { method: "POST", body: JSON.stringify(data) });

// ─── Duplicates ───────────────────────────────────────────────────────────────

export const fetchAccountDuplicates = () =>
  customFetch<unknown>("/api/crm/accounts/duplicates");

export const fetchContactDuplicates = () =>
  customFetch<unknown>("/api/crm/contacts/duplicates");

export const mergeAccounts = (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
  customFetch<unknown>("/api/crm/accounts/merge", { method: "POST", body: JSON.stringify(data) });

export const mergeContacts = (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
  customFetch<unknown>("/api/crm/contacts/merge", { method: "POST", body: JSON.stringify(data) });

// ─── Segmentation ─────────────────────────────────────────────────────────────

export const fetchSegments = () =>
  customFetch<unknown>("/api/crm/segments");

export const createSegment = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/segments", { method: "POST", body: JSON.stringify(data) });

export const updateSegment = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/segments/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteSegment = (id: string) =>
  customFetch<unknown>(`/api/crm/segments/${id}`, { method: "DELETE" });

// ─── CSV Import ───────────────────────────────────────────────────────────────

export const importCsv = (data: { entityType: string; rows: Record<string, string>[]; fieldMapping: Record<string, string> }) => {
  const path = data.entityType === "accounts" || data.entityType === "customers" ? "customers" : "contacts";
  return customFetch<unknown>(`/api/crm/csv-import/${path}`, { method: "POST", body: JSON.stringify(data.rows) });
};

// ─── Saved Views ──────────────────────────────────────────────────────────

export const fetchSavedViews = (entityType?: string) =>
  customFetch<unknown>(`/api/crm/saved-views${entityType ? `?entityType=${entityType}` : ""}`);

export const createSavedView = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/crm/saved-views", { method: "POST", body: JSON.stringify(data) });

export const updateSavedView = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/crm/saved-views/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteSavedView = (id: string) =>
  customFetch<unknown>(`/api/crm/saved-views/${id}`, { method: "DELETE" });

// ─── Favorites ─────────────────────────────────────────────────────────────────

export const fetchFavorites = (entityType?: string) =>
  customFetch<unknown>(`/api/crm/favorites${entityType ? `?entityType=${entityType}` : ""}`);

export const addFavorite = (entityType: string, entityId: string) =>
  customFetch<unknown>("/api/crm/favorites", { method: "POST", body: JSON.stringify({ entityType, entityId }) });

export const removeFavorite = (id: string) =>
  customFetch<unknown>(`/api/crm/favorites/${id}`, { method: "DELETE" });

// ─── Email Signatures ─────────────────────────────────────────────────────────

export const fetchEmailSignatures = () =>
  customFetch<EmailSignature[]>("/api/crm/email-signatures");

export const createEmailSignature = (data: Record<string, unknown>) =>
  customFetch<EmailSignature>("/api/crm/email-signatures", { method: "POST", body: JSON.stringify(data) });

export const updateEmailSignature = (id: string, data: Record<string, unknown>) =>
  customFetch<EmailSignature>(`/api/crm/email-signatures/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteEmailSignature = (id: string) =>
  customFetch<unknown>(`/api/crm/email-signatures/${id}`, { method: "DELETE" });

// ─── Email Messages (threading + tracking) ────────────────────────────────────

export const fetchCrmEmails = (entityType: string, entityId: string) =>
  customFetch<EmailThreadList>(`/api/crm/emails/${entityType}/${entityId}`);

export const composeCrmEmail = (data: Record<string, unknown>) =>
  customFetch<EmailMessage>("/api/crm/emails", { method: "POST", body: JSON.stringify(data) });

export const fetchCrmEmailTracking = (id: string) =>
  customFetch<EmailTrackingSummary>(`/api/crm/emails/${id}/tracking`);

export interface EmailSignature {
  id: string;
  tenantId: string;
  userId: string;
  name: string;
  bodyHtml: string;
  bodyText?: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailMessage {
  id: string;
  tenantId: string;
  customerEntityType: string;
  entityId: string;
  direction: string;
  to: string;
  from: string;
  subject: string;
  bodyHtml: string;
  bodyText?: string | null;
  inReplyTo?: string | null;
  threadId?: string | null;
  messageId?: string | null;
  trackingId?: string | null;
  sentAt: string;
  createdAt: string;
  deliveryStatus?: string;
  deliveryError?: string | null;
}

export interface EmailTrackingEvent {
  id: string;
  trackingId: string;
  eventType: "open" | "click";
  url?: string | null;
  userAgent?: string | null;
  ip?: string | null;
  occurredAt: string;
}

export interface EmailTrackingSummary {
  openCount: number;
  clickCount: number;
  firstOpenedAt?: string | null;
  firstClickedAt?: string | null;
  lastOpenedAt?: string | null;
  lastClickedAt?: string | null;
  events: EmailTrackingEvent[];
}

export interface EmailThread {
  threadId: string;
  subject: string;
  startedAt: string;
  lastActivityAt: string;
  messageCount: number;
  messages: EmailMessage[];
}

export interface EmailThreadList {
  entityType: string;
  entityId: string;
  total: number;
  threads: EmailThread[];
}
