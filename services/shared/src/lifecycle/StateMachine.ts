export interface TransitionDefinition {
  from: string | string[];
  to: string;
  label: string;
  requiredPermission?: string;
}

export interface StateMachineConfig {
  states: string[];
  transitions: TransitionDefinition[];
  hooks?: StateMachineHooks;
}

export interface TransitionContext {
  userId: string;
  tenantId: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
  permissions?: string[];
}

export interface AvailableTransition {
  from: string;
  to: string;
  label: string;
  requiredPermission?: string;
  allowed: boolean;
  reason?: string;
}

export interface StateMachineHooks {
  onTransition?: (from: string, to: string, context: TransitionContext) => Promise<void>;
  onEnter?: (state: string, context: TransitionContext) => Promise<void>;
  onExit?: (state: string, context: TransitionContext) => Promise<void>;
}

export class StateMachine {
  public readonly entityType: string;
  private config: StateMachineConfig;
  private stateSet: Set<string>;
  private transitionMap: Map<string, TransitionDefinition[]>;

  constructor(entityType: string, config: StateMachineConfig) {
    this.entityType = entityType;
    this.config = config;
    this.stateSet = new Set(config.states);
    this.transitionMap = new Map();

    for (const t of config.transitions) {
      const froms = Array.isArray(t.from) ? t.from : [t.from];
      for (const from of froms) {
        if (!this.transitionMap.has(from)) {
          this.transitionMap.set(from, []);
        }
        this.transitionMap.get(from)!.push(t);
      }
    }
  }

  canTransition(
    currentState: string,
    targetState: string,
    context?: TransitionContext,
  ): { allowed: boolean; reason?: string } {
    if (!this.stateSet.has(currentState)) {
      return { allowed: false, reason: `Unknown state: ${currentState}` };
    }
    if (!this.stateSet.has(targetState)) {
      return { allowed: false, reason: `Unknown state: ${targetState}` };
    }

    const transitions = this.transitionMap.get(currentState) || [];
    const matching = transitions.find((t) => t.to === targetState);

    if (!matching) {
      return {
        allowed: false,
        reason: `No valid transition from '${currentState}' to '${targetState}'`,
      };
    }

    if (matching.requiredPermission && context?.permissions) {
      const hasPermission = context.permissions.includes(matching.requiredPermission);
      if (!hasPermission) {
        return {
          allowed: false,
          reason: `Missing required permission: ${matching.requiredPermission}`,
        };
      }
    }

    return { allowed: true };
  }

  async transition(
    currentState: string,
    targetState: string,
    context: TransitionContext,
  ): Promise<string> {
    const check = this.canTransition(currentState, targetState, context);
    if (!check.allowed) {
      throw new Error(check.reason || 'Transition not allowed');
    }

    if (this.config.hooks?.onExit) {
      await this.config.hooks.onExit(currentState, context);
    }

    if (this.config.hooks?.onTransition) {
      await this.config.hooks.onTransition(currentState, targetState, context);
    }

    if (this.config.hooks?.onEnter) {
      await this.config.hooks.onEnter(targetState, context);
    }

    return targetState;
  }

  getAvailableTransitions(
    currentState: string,
    context?: TransitionContext,
  ): AvailableTransition[] {
    const transitions = this.transitionMap.get(currentState) || [];
    return transitions.map((t) => {
      const check = this.canTransition(currentState, t.to, context);
      return {
        from: currentState,
        to: t.to,
        label: t.label,
        requiredPermission: t.requiredPermission,
        allowed: check.allowed,
        reason: check.reason,
      };
    });
  }

  getStates(): string[] {
    return [...this.config.states];
  }

  isValidState(state: string): boolean {
    return this.stateSet.has(state);
  }
}
