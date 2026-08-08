import { leadQualificationAgent } from "./leadQualificationAgent.js";
import { opportunityScoringAgent } from "./opportunityScoringAgent.js";

const LEAD_SERVICE_URL = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
const CRM_SERVICE_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";

export interface AutonomousSellingInput {
  type: "opportunity" | "lead";
  entityId: string;
  tenantId: string;
  userId: string;
  ownerId: string;
  autoExecute?: boolean;
}

export type SellingActionType =
  | "create_task"
  | "send_email"
  | "update_stage"
  | "log_activity"
  | "notify_rep"
  | "escalate"
  | "auto_qualify";

export interface SellingAction {
  id: string;
  type: SellingActionType;
  priority: "critical" | "high" | "medium" | "low";
  label: string;
  description: string;
  autoExecutable: boolean;
  payload: Record<string, unknown>;
}

export interface AutonomousSellingResult {
  entityId: string;
  entityType: "opportunity" | "lead";
  aiWinProbability?: number;
  dealHealth?: string;
  qualificationStatus?: string;
  grade?: string;
  actionsGenerated: number;
  actions: SellingAction[];
  autoExecuted: SellingAction[];
  executionSummary: string;
  alertMessage?: string;
  nextReviewAt?: string;
}

export class AutonomousSellingAgent {
  async run(input: AutonomousSellingInput): Promise<AutonomousSellingResult> {
    const actions: SellingAction[] = [];
    const autoExecuted: SellingAction[] = [];
    let aiWinProbability: number | undefined;
    let dealHealth: string | undefined;
    let qualificationStatus: string | undefined;
    let grade: string | undefined;

    if (input.type === "opportunity") {
      const scoring = await opportunityScoringAgent.score({
        opportunityId: input.entityId,
        tenantId: input.tenantId,
        userId: input.userId,
      });
      aiWinProbability = scoring.aiWinProbability;
      dealHealth = scoring.dealHealth;
      grade = scoring.grade;

      for (const action of scoring.actions) {
        actions.push({
          id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: action.actionType as SellingActionType,
          priority: "medium",
          label: action.label,
          description: action.label,
          autoExecutable: false,
          payload: action.payload,
        });
      }

      if (scoring.dealHealth === "stalled" || scoring.dealHealth === "at_risk") {
        actions.push({
          id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: "log_activity",
          priority: "high",
          label: `Re-engage ${scoring.dealHealth} deal`,
          description: `Deal health is ${scoring.dealHealth} with ${scoring.riskScore} risk score`,
          autoExecutable: false,
          payload: { opportunityId: input.entityId },
        });
      }
    } else {
      const qualification = await leadQualificationAgent.qualify({
        leadId: input.entityId,
        tenantId: input.tenantId,
        userId: input.userId,
      });
      qualificationStatus = qualification.isQualified ? "qualified" : "unqualified";
      grade = qualification.grade;

      if (qualification.isQualified) {
        actions.push({
          id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: "auto_qualify",
          priority: "high",
          label: "Qualify lead",
          description: `Lead graded ${qualification.grade} — ${qualification.recommendation}`,
          autoExecutable: true,
          payload: { leadId: input.entityId, ownerId: input.ownerId },
        });
        actions.push({
          id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: "create_task",
          priority: qualification.suggestedAction === "escalate_to_sales" ? "critical" : "high",
          label: "Schedule discovery call",
          description: qualification.reasoning,
          autoExecutable: true,
          payload: { leadId: input.entityId, ownerId: input.ownerId, dueDays: 1 },
        });
      } else {
        actions.push({
          id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: "send_email",
          priority: "medium",
          label: "Add to nurture sequence",
          description: `Lead graded ${qualification.grade} — not yet sales-ready`,
          autoExecutable: true,
          payload: { leadId: input.entityId },
        });
      }
    }

    if (input.autoExecute) {
      for (const action of actions) {
        if (action.autoExecutable) {
          const executed = await this.executeAction(action, input);
          if (executed) autoExecuted.push(action);
        }
      }
    }

    return {
      entityId: input.entityId,
      entityType: input.type,
      aiWinProbability,
      dealHealth,
      qualificationStatus,
      grade,
      actionsGenerated: actions.length,
      actions,
      autoExecuted,
      executionSummary: `${actions.length} actions generated, ${autoExecuted.length} auto-executed`,
      alertMessage: this.buildAlert(input.type, dealHealth, qualificationStatus, aiWinProbability),
      nextReviewAt: this.calculateNextReview(dealHealth, qualificationStatus),
    };
  }

  async processPipeline(tenantId: string, userId: string, ownerId: string): Promise<AutonomousSellingResult[]> {
    const results: AutonomousSellingResult[] = [];

    try {
      const res = await fetch(`${LEAD_SERVICE_URL}/api/leads/opportunities?limit=50&offset=0`, {
        headers: { "x-tenant-id": tenantId },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: Array<{ id?: string }> } | Array<{ id?: string }>;
      const items = Array.isArray(data) ? data : (data.items ?? []);

      for (const item of items as Array<{ id?: string }>) {
        if (!item.id) continue;
        try {
          const result = await this.run({
            type: "opportunity",
            entityId: item.id,
            tenantId,
            userId,
            ownerId,
            autoExecute: false,
          });
          if (result.actionsGenerated > 0) results.push(result);
        } catch {
          // skip failed items
        }
      }
    } catch {
      // non-blocking
    }

    return results;
  }

  private async executeAction(action: SellingAction, input: AutonomousSellingInput): Promise<boolean> {
    try {
      switch (action.type) {
        case "log_activity": {
          await fetch(`${CRM_SERVICE_URL}/api/crm/activities`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-tenant-id": input.tenantId },
            body: JSON.stringify({
              entityType: "opportunity",
              entityId: input.entityId,
              activityType: "note",
              subject: `[AI] ${action.label}`,
              description: action.description,
              assignedToUserId: input.userId,
              status: "done",
              completedAt: new Date().toISOString(),
            }),
          });
          return true;
        }

        case "create_task": {
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + ((action.payload.dueDays as number) ?? 3));
          await fetch(`${CRM_SERVICE_URL}/api/crm/activities`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-tenant-id": input.tenantId },
            body: JSON.stringify({
              entityType: input.type,
              entityId: input.entityId,
              activityType: "task",
              subject: `[AI] ${action.label}`,
              description: action.description,
              assignedToUserId: action.payload.ownerId ?? input.ownerId,
              status: "planned",
              dueDate: dueDate.toISOString(),
            }),
          });
          return true;
        }

        case "auto_qualify": {
          await fetch(`${LEAD_SERVICE_URL}/api/leads/${input.entityId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", "x-tenant-id": input.tenantId },
            body: JSON.stringify({ status: "qualified" }),
          });
          return true;
        }

        case "send_email": {
          await fetch(`${LEAD_SERVICE_URL}/api/leads/${input.entityId}/enroll-nurture`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-tenant-id": input.tenantId },
          });
          return true;
        }

        default:
          return false;
      }
    } catch (error) {
      console.error(`[AutonomousSellingAgent] Failed to execute action ${action.id}:`, error);
      return false;
    }
  }

  private buildAlert(
    entityType: string,
    dealHealth?: string,
    qualificationStatus?: string,
    aiWinProbability?: number
  ): string {
    if (entityType === "opportunity") {
      if (dealHealth === "stalled") return "[CRITICAL] Deal stalled — immediate action required";
      if (dealHealth === "at_risk") return `[WARNING] Deal at risk (${aiWinProbability}% win probability)`;
      return `[OK] Deal healthy with ${aiWinProbability}% win probability`;
    } else {
      if (qualificationStatus === "qualified") return `[QUALIFIED] Lead ready for sales`;
      return `[NURTURE] Lead added to nurture sequence`;
    }
  }

  private calculateNextReview(dealHealth?: string, qualificationStatus?: string): string {
    const days = dealHealth === "stalled" ? 1
      : dealHealth === "at_risk" ? 3
      : qualificationStatus === "qualified" ? 2
      : 14;
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString();
  }
}

export const autonomousSellingAgent = new AutonomousSellingAgent();
