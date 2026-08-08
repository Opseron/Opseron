# ADR-014: Workflow Engine

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 3.3 — Workflow Engine  

## Context

A workflow service exists (`workflow-service`, port 3012) with:
- Visual workflow editor (XYFlow)
- Workflow CRUD
- Contract expiry triggers
- Kafka event consumer for workflow triggers
- Approval workflow support (partial)

However:
- Workflow is a standalone service, not a platform capability
- Hardcoded business logic exists across services that should be workflow-driven
- No workflow action library exists — each action is custom code
- No retry/rollback mechanism for failed workflow steps
- No approval pause/resume in workflow execution
- No AI-assisted workflow builder

## Decisions

### 1. Workflow as Platform Capability

**Decision**: Workflow engine becomes a core platform capability owned by `operations-svc`, not a standalone service. Every business object can participate in workflows.

**Architecture**:
```
┌─────────────────────────────────────────────────────────────┐
│                    WORKFLOW ENGINE                           │
│                                                             │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────┐ │
│  │ Trigger      │  │ Condition    │  │ Action             │ │
│  │ System       │  │ Evaluator    │  │ Executor           │ │
│  │              │  │              │  │                    │ │
│  │ • Event      │  │ • Field      │  │ • Create Record   │ │
│  │ • Schedule   │  │ • Expression │  │ • Update Record   │ │
│  │ • Webhook    │  │ • Formula    │  │ • Send Email      │ │
│  │ • Manual     │  │ • Script     │  │ • Send Webhook    │ │
│  │ • Time-based │  │              │  │ • Call API        │ │
│  │              │  │              │  │ • AI Action       │ │
│  │              │  │              │  │ • Approval        │ │
│  └─────────────┘  └──────────────┘  │ • Wait/Delay      │ │
│                                      │ • Sub-Workflow    │ │
│                                      │ • HTTP Request    │ │
│                                      └────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### 2. Trigger Types

**Decision**: Support 5 trigger types:

| Trigger | Source | Use Case |
|---------|--------|----------|
| **Event** | Kafka topic | "When lead status changes to 'qualified'" |
| **Schedule** | Cron / BullMQ | "Every Monday at 9 AM, check expiring contracts" |
| **Webhook** | HTTP POST | "When Zapier sends a webhook" |
| **Manual** | User click | "When user clicks 'Request Approval'" |
| **Time-based** | Relative to field | "3 days before contract expiry" |

### 3. Action Library

**Decision**: Pre-built action library that modules can extend.

```typescript
interface WorkflowAction {
  id: string;                    // "send_email", "create_record", etc.
  label: string;                 // "Send Email"
  category: 'communication' | 'data' | 'integration' | 'ai' | 'control';
  
  // Schema for action configuration (rendered in workflow editor)
  configSchema: JSONSchema;
  
  // Execution function
  execute: (context: ActionContext) => Promise<ActionResult>;
}
```

**Built-in actions**:

| Action | Category | Config | Behavior |
|--------|----------|--------|----------|
| Create Record | Data | Object type, field values | Creates a new business object |
| Update Record | Data | Object type, ID, field values | Updates an existing object |
| Send Email | Communication | Template, recipients, CC/BCC | Sends via notification service |
| Send Notification | Communication | User/role, title, body | In-app notification |
| Send Webhook | Integration | URL, payload, headers | HTTP POST with retry |
| Call API | Integration | Method, URL, headers, body | Generic HTTP request |
| AI Action | AI | Prompt template, model | Executes AI action with context |
| Request Approval | Control | Approver(s), deadline | Pauses workflow until approved/rejected |
| Wait/Delay | Control | Duration or timestamp | Pauses execution for time-based triggers |
| Sub-Workflow | Control | Workflow ID, input mapping | Executes another workflow |
| Evaluate Condition | Control | Expression | Branching logic (if/else) |
| HTTP Request | Integration | Method, URL, headers, body | External API call |
| Calculate Formula | Data | Formula expression | Field calculation and update |
| Transform Data | Data | Mapping rules | Data transformation before next action |

### 4. Approval Pause/Resume

**Decision**: Approval actions pause workflow execution until resolution.

```
Action 1 → Action 2 → [APPROVAL] → Action 3 (if approved)
                            │
                    ┌───────┴───────┐
                    ▼               ▼
                Approved        Rejected
                    │               │
                    ▼               ▼
              Action 3           Action 4
                              (notify rejection)
```

**Implementation**:
- Paused workflows are stored in `workflow_paused_instances` table
- Approval notification sent to approver (in-app + email)
- Approver clicks "Approve" or "Reject" (with optional comment)
- Resolution triggers workflow resume with `approved: true/false` context
- Deadline: if not resolved by deadline, auto-reject or escalate

### 5. Retry & Rollback

**Decision**: Every action supports retry and rollback.

```typescript
interface WorkflowAction {
  // ...
  retryConfig?: {
    maxRetries: number;          // Default: 3
    backoffMs: number;           // Default: 1000 (exponential)
    onRetryExhausted: 'fail' | 'skip' | 'rollback';
  };
  
  rollback?: (context: RollbackContext) => Promise<void>;
}
```

**Retry behavior**:
- Transient failures (timeout, network error, 503): retry with exponential backoff
- Permanent failures (validation error, 400, 404): fail immediately, no retry
- After retry exhaustion: fail the workflow instance

**Rollback behavior**:
- Each action that creates/updates data MUST implement a rollback function
- On workflow failure, rollback executes in reverse order
- Rollback is best-effort (cannot rollback external side effects like sent emails)
- Rollback failures are logged but do not prevent subsequent rollbacks

### 6. Workflow Definition Schema

**Decision**: Workflows are JSON-based DAGs with versioning.

```typescript
interface WorkflowDefinition {
  id: UUID;
  tenantId: UUID;
  name: string;
  description: string;
  version: number;
  trigger: {
    type: 'event' | 'schedule' | 'webhook' | 'manual' | 'time-based';
    config: Record<string, unknown>;
    // Event: { topic: "lead.status_changed", filter: "newStatus = 'qualified'" }
    // Schedule: { cron: "0 9 * * 1" }
    // Time-based: { field: "contract.endDate", offset: "-3d", direction: "before" }
  };
  steps: WorkflowStep[];  // DAG — ordered by dependencies
  metadata: {
    createdById: UUID;
    createdAt: Timestamp;
    updatedAt: Timestamp;
    lastRunAt?: Timestamp;
    enabled: boolean;
  };
}

interface WorkflowStep {
  id: UUID;
  label: string;
  action: string;                 // Action ID
  config: Record<string, unknown>; // Action-specific config
  dependsOn: UUID[];              // Step IDs that must complete before this one
  conditions?: {
    expression: string;           // "{{steps.step1.output.status}} == 'approved'"
    description: string;
  };
  retryConfig?: RetryConfig;
  onFailure?: 'fail' | 'skip' | 'rollback';
}
```

### 7. AI-Assisted Workflow Builder

**Decision**: Integrate AI into the workflow builder.

- **Natural language → Workflow**: User types "Send an email to the account owner when a high-priority ticket is created" → AI generates workflow definition
- **Smart suggestions**: Based on existing workflows, suggest next steps or alternative actions
- **Optimization**: AI analyzes workflow execution history and suggests performance improvements

### 8. Workflow Instance & Execution History

**Decision**: Every workflow execution creates an immutable instance record.

```typescript
interface WorkflowInstance {
  id: UUID;
  workflowId: UUID;
  workflowVersion: number;
  tenantId: UUID;
  triggeredBy: string;          // User ID, "schedule", "webhook", "system"
  triggerEventId?: string;      // Kafka event ID
  status: 'running' | 'paused' | 'completed' | 'failed' | 'rolled_back';
  steps: WorkflowStepExecution[];
  context: Record<string, unknown>;  // Input context
  startedAt: Timestamp;
  completedAt?: Timestamp;
  error?: {
    stepId: UUID;
    action: string;
    message: string;
    stack?: string;
  };
}
```

### 9. Migration from Hardcoded Logic

**Decision**: Move hardcoded business logic into workflows.

| Current Location | Logic | Target Workflow |
|-----------------|-------|-----------------|
| `lead-service` — lead conversion | Create opportunity, notify owner, score | `lead.converted` event workflow |
| `ticket-service` — SLA enforcement | Check SLA, escalate, notify | `ticket.sla_timer` time-based workflow |
| `commerce-service` — contract renewal | Check expiry, notify, create renewal quote | `contract.expiring` event workflow |
| `hr-service` — employee onboarding | Create user, assign role, notify IT | `employee.created` event workflow |
| `project-service` — auto-provision | Create project from opportunity | `opportunity.closed_won` event workflow |
| `finance-service` — dunning | Send reminders, escalate, apply fees | `invoice.overdue` time-based workflow |

## Consequences

- +Workflow becomes the brain of the platform — business logic is configurable, not hardcoded
- +Non-developers can automate processes via the visual workflow builder
- +Retry/rollback makes workflows resilient to transient failures
- +Approval pause/resume enables human-in-the-loop automation
- -Migrating existing hardcoded logic to workflows is a significant effort
- -Workflow execution history can grow large (mitigated by retention policies)
- -AI-assisted builder requires copilot-service integration
- -Rollback of external side effects (emails, webhooks) is inherently limited
