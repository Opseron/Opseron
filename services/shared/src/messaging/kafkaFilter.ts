export interface TenantMessage {
  tenantId: string;
  eventType: string;
  payload: unknown;
  timestamp?: string;
  correlationId?: string;
}

export class KafkaTenantFilter {
  private tenantSubscriptions: Map<string, Set<string>>;
  private topicTenantIndex: Map<string, Set<string>>;

  constructor() {
    this.tenantSubscriptions = new Map();
    this.topicTenantIndex = new Map();
  }

  subscribe(tenantId: string, topic: string): void {
    if (!this.tenantSubscriptions.has(tenantId)) {
      this.tenantSubscriptions.set(tenantId, new Set());
    }
    this.tenantSubscriptions.get(tenantId)!.add(topic);

    if (!this.topicTenantIndex.has(topic)) {
      this.topicTenantIndex.set(topic, new Set());
    }
    this.topicTenantIndex.get(topic)!.add(tenantId);
  }

  unsubscribe(tenantId: string, topic: string): void {
    const tenantTopics = this.tenantSubscriptions.get(tenantId);
    if (tenantTopics) {
      tenantTopics.delete(topic);
      if (tenantTopics.size === 0) {
        this.tenantSubscriptions.delete(tenantId);
      }
    }

    const topicTenants = this.topicTenantIndex.get(topic);
    if (topicTenants) {
      topicTenants.delete(tenantId);
      if (topicTenants.size === 0) {
        this.topicTenantIndex.delete(topic);
      }
    }
  }

  unsubscribeAll(tenantId: string): void {
    const topics = this.tenantSubscriptions.get(tenantId);
    if (topics) {
      for (const topic of topics) {
        const topicTenants = this.topicTenantIndex.get(topic);
        if (topicTenants) {
          topicTenants.delete(tenantId);
          if (topicTenants.size === 0) {
            this.topicTenantIndex.delete(topic);
          }
        }
      }
    }
    this.tenantSubscriptions.delete(tenantId);
  }

  shouldProcess(tenantId: string, topic: string): boolean {
    const tenantTopics = this.tenantSubscriptions.get(tenantId);
    if (!tenantTopics) return true;
    return tenantTopics.has(topic);
  }

  getSubscribedTenants(topic: string): string[] {
    const tenants = this.topicTenantIndex.get(topic);
    return tenants ? Array.from(tenants) : [];
  }

  getSubscribedTopics(tenantId: string): string[] {
    const topics = this.tenantSubscriptions.get(tenantId);
    return topics ? Array.from(topics) : [];
  }

  filterMessage(tenantId: string, topic: string): boolean {
    return this.shouldProcess(tenantId, topic);
  }

  isolateConsumerGroup(groupId: string, tenantId: string): string {
    return `${groupId}--${tenantId}`;
  }
}
