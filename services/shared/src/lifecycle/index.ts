export { StateMachine } from './StateMachine.js';
export type {
  TransitionDefinition,
  StateMachineConfig,
  TransitionContext,
  AvailableTransition,
  StateMachineHooks,
} from './StateMachine.js';

export {
  LEAD_STATES,
  TICKET_STATES,
  QUOTATION_STATES,
  ORDER_STATES,
  PROJECT_STATES,
  CAMPAIGN_STATES,
  INVOICE_STATES,
  EMPLOYEE_STATES,
  ARTICLE_STATES,
  PRODUCT_STATES,
  STATE_MACHINES,
} from './predefinedMachines.js';

export { RecycleBinService } from './RecycleBinService.js';
export type { RecycledItem, SoftDeleteParams } from './RecycleBinService.js';

export { TimeTravelService } from './TimeTravelService.js';
export type { AuditChange, TimelineEvent } from './TimeTravelService.js';
