import type { RelationshipHook, ObjectRelationship, NewObjectRelationship } from '../schema/relationships.js';

export class HookRegistry {
  private hooks: Map<string, RelationshipHook> = new Map();

  register(hookName: string, hook: RelationshipHook): void {
    this.hooks.set(hookName, hook);
  }

  unregister(hookName: string): void {
    this.hooks.delete(hookName);
  }

  getBeforeCreate(): Array<(rel: NewObjectRelationship) => Promise<NewObjectRelationship | null>> {
    const fns: Array<(rel: NewObjectRelationship) => Promise<NewObjectRelationship | null>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.beforeCreate) fns.push(hook.beforeCreate);
    }
    return fns;
  }

  getAfterCreate(): Array<(rel: ObjectRelationship) => Promise<void>> {
    const fns: Array<(rel: ObjectRelationship) => Promise<void>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.afterCreate) fns.push(hook.afterCreate);
    }
    return fns;
  }

  getBeforeDelete(): Array<(rel: ObjectRelationship) => Promise<boolean>> {
    const fns: Array<(rel: ObjectRelationship) => Promise<boolean>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.beforeDelete) fns.push(hook.beforeDelete);
    }
    return fns;
  }

  getAfterDelete(): Array<(rel: ObjectRelationship) => Promise<void>> {
    const fns: Array<(rel: ObjectRelationship) => Promise<void>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.afterDelete) fns.push(hook.afterDelete);
    }
    return fns;
  }

  getBeforeLink(): Array<(sourceId: string, targetId: string, type: string, tenantId: string) => Promise<boolean>> {
    const fns: Array<(sourceId: string, targetId: string, type: string, tenantId: string) => Promise<boolean>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.beforeLink) fns.push(hook.beforeLink);
    }
    return fns;
  }

  getAfterLink(): Array<(sourceId: string, targetId: string, type: string, tenantId: string) => Promise<void>> {
    const fns: Array<(sourceId: string, targetId: string, type: string, tenantId: string) => Promise<void>> = [];
    for (const hook of this.hooks.values()) {
      if (hook.afterLink) fns.push(hook.afterLink);
    }
    return fns;
  }

  getAllHooks(): Map<string, RelationshipHook> {
    return new Map(this.hooks);
  }
}

export const relationshipHooks = new HookRegistry();
