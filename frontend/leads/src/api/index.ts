/**
 * Leads API functions — use customFetch from @workspace/api-client-react.
 * Prefer importing hooks from src/hooks/index.ts for React components.
 * These functions are kept for non-hook usage (e.g. form submit handlers).
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchLeads = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/leads${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchLead = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}`);

export const createLead = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/leads", { method: "POST", body: JSON.stringify(data) });

export const updateLead = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteLead = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}`, { method: "DELETE" });

export const convertLead = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}/convert`, { method: "POST" });

export const fetchPipelineKanban = () =>
  customFetch<unknown>("/api/leads/pipeline/kanban");

export const fetchLeadForecast = () =>
  customFetch<unknown>("/api/leads/forecast");

export const bulkUpdateLeads = (data: { ids: string[]; action: string; value?: string }) =>
  customFetch<unknown>("/api/leads/bulk", { method: "PATCH", body: JSON.stringify(data) });

export const fetchOpportunities = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/leads/opportunities${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchOpportunitiesForecast = () =>
  customFetch<unknown>("/api/leads/opportunities/forecast");

export const createOpportunity = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/leads/opportunities", { method: "POST", body: JSON.stringify(data) });

export const updateOpportunity = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const fetchLeadDuplicates = () =>
  customFetch<unknown>("/api/leads/duplicates");

export const mergeLeads = (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
  customFetch<unknown>("/api/leads/merge", { method: "POST", body: JSON.stringify(data) });

export const importLeads = (data: { rows: Record<string, string>[]; fieldMapping: Record<string, string> }) =>
  customFetch<unknown>("/api/leads/import", { method: "POST", body: JSON.stringify(data) });

export const fetchAssignmentRules = () =>
  customFetch<unknown>("/api/leads/assignment-rules");

export const createAssignmentRule = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/leads/assignment-rules", { method: "POST", body: JSON.stringify(data) });

export const updateAssignmentRule = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/leads/assignment-rules/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteAssignmentRule = (id: string) =>
  customFetch<unknown>(`/api/leads/assignment-rules/${id}`, { method: "DELETE" });

export const evaluateAssignmentRule = (leadPayload: Record<string, unknown>) =>
  customFetch<unknown>("/api/leads/assignment-rules/evaluate", { method: "POST", body: JSON.stringify(leadPayload) });

export const fetchWinLoss = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/leads/opportunities/win-loss${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchForecastManager = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/leads/opportunities/forecast-manager${params ? `?${new URLSearchParams(params)}` : ""}`);

export const overrideForecast = (id: string, data: { forecastCategory: string; overrideNote: string }) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/forecast-override`, { method: "PATCH", body: JSON.stringify(data) });

export const fetchLeadScoreHistory = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}/score-history`);

export const fetchLeadFieldHistory = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}/history`);

export const fetchLeadActivities = (id: string) =>
  customFetch<unknown>(`/api/leads/${id}/activities`);

export const updateActivityOutcome = (activityId: string, data: { outcome: string; notes?: string }) =>
  customFetch<unknown>(`/api/activities/${activityId}/outcome`, { method: "PATCH", body: JSON.stringify(data) });

export const uploadLeadFile = (leadId: string, formData: FormData) =>
  customFetch<unknown>(`/api/leads/${leadId}/files`, { method: "POST", body: formData });

export const fetchLeadFiles = (leadId: string) =>
  customFetch<unknown>(`/api/leads/${leadId}/files`);

export const deleteLeadFile = (leadId: string, fileId: string) =>
  customFetch<unknown>(`/api/leads/${leadId}/files/${fileId}`, { method: "DELETE" });

export const fetchOpportunity = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}`);

export const fetchOpportunityRiskScore = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/risk-score`);

export const fetchOpportunityNextAction = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/next-action`);

export const fetchOpportunityContacts = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/contacts`);

export const addOpportunityContact = (id: string, data: { contactId: string; role: string }) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/contacts`, { method: "POST", body: JSON.stringify(data) });

export const removeOpportunityContact = (id: string, contactId: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/contacts/${contactId}`, { method: "DELETE" });

export const fetchOpportunityTeam = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/team`);

export const addOpportunityTeamMember = (id: string, data: { userId: string; role: string }) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/team`, { method: "POST", body: JSON.stringify(data) });

export const removeOpportunityTeamMember = (id: string, userId: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/team/${userId}`, { method: "DELETE" });

export const fetchOpportunityStageHistory = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/stage-history`);

export const fetchLinkedQuotes = (opportunityId: string) =>
  customFetch<unknown>(`/api/quotations?opportunityId=${opportunityId}`);

export const fetchOpportunityActivities = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/activities`);

export const fetchOpportunityFiles = (id: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/files`);

export const uploadOpportunityFile = (id: string, formData: FormData) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/files`, { method: "POST", body: formData });

export const deleteOpportunityFile = (id: string, fileId: string) =>
  customFetch<unknown>(`/api/leads/opportunities/${id}/files/${fileId}`, { method: "DELETE" });
