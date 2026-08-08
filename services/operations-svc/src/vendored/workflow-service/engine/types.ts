export interface WorkflowDefinition {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  version: number;
  trigger: WorkflowTrigger;
  steps: WorkflowStep[];
  metadata: WorkflowMetadata;
}

export interface WorkflowTrigger {
  type: 'event' | 'schedule' | 'webhook' | 'manual' | 'time-based';
  config: Record<string, unknown>;
}

export interface WorkflowStep {
  id: string;
  label: string;
  action: string;
  config: Record<string, unknown>;
  dependsOn: string[];
  conditions?: { expression: string; description: string };
  retryConfig?: { maxRetries: number; backoffMs: number };
  onFailure?: 'fail' | 'skip' | 'rollback';
}

export interface WorkflowMetadata {
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  tags?: string[];
  category?: string;
}

export interface WorkflowInstance {
  id: string;
  workflowId: string;
  workflowVersion: number;
  tenantId: string;
  triggeredBy: string;
  triggerEventId?: string;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'rolled_back';
  steps: WorkflowStepExecution[];
  context: Record<string, unknown>;
  startedAt: string;
  completedAt?: string;
  error?: { stepId: string; action: string; message: string };
}

export interface WorkflowStepExecution {
  stepId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'rolled_back';
  startedAt?: string;
  completedAt?: string;
  output?: Record<string, unknown>;
  error?: string;
  retryCount: number;
}

export interface PendingApproval {
  id: string;
  instanceId: string;
  stepId: string;
  tenantId: string;
  workflowId: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedBy: string;
  approverIds: string[];
  reason: string;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}
