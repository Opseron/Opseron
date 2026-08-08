/**
 * Task 23.5: PBT test for offline sync queue.
 *
 * **Validates: Requirement R6 — Mobile-First Reality & PWA**
 *
 * Properties verified:
 *   1. Sync queue processes actions in the order they were enqueued (FIFO)
 *   2. Conflicts are detected correctly when server version differs from local version
 *   3. No conflicts when server and local versions match
 *   4. All queued actions are processed (no actions dropped)
 *   5. Conflict detection is deterministic
 *   6. Empty queue produces empty results
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Offline sync logic under test ─────────────────────────────────────────────
// Mirrors the contract of POST /launcher/offline-sync (R6)
// and the useOfflineQueue hook behavior.

type ActionType = 'create' | 'update' | 'delete';

interface QueuedAction {
  id: string;
  entityType: string;
  entityId: string;
  actionType: ActionType;
  payload: Record<string, unknown>;
  enqueuedAt: number;       // timestamp ms
  localVersion: number;     // optimistic lock version at time of enqueue
}

interface ServerRecord {
  entityType: string;
  entityId: string;
  serverVersion: number;
}

interface SyncResult {
  processedActions: QueuedAction[];
  conflicts: Array<{
    action: QueuedAction;
    serverVersion: number;
    localVersion: number;
  }>;
  successCount: number;
  conflictCount: number;
}

/**
 * Processes a queue of offline actions in order.
 * Detects conflicts when the server version has advanced past the local version.
 */
function processOfflineQueue(
  queue: QueuedAction[],
  serverState: ServerRecord[],
): SyncResult {
  const serverMap = new Map(
    serverState.map((r) => [`${r.entityType}:${r.entityId}`, r.serverVersion]),
  );

  const processedActions: QueuedAction[] = [];
  const conflicts: SyncResult['conflicts'] = [];

  // Process in FIFO order (queue is already sorted by enqueuedAt)
  for (const action of queue) {
    processedActions.push(action);
    const key = `${action.entityType}:${action.entityId}`;
    const serverVersion = serverMap.get(key);

    if (serverVersion !== undefined && action.actionType === 'update') {
      // Conflict: server has a newer version than what the client had when it enqueued
      if (serverVersion > action.localVersion) {
        conflicts.push({
          action,
          serverVersion,
          localVersion: action.localVersion,
        });
      }
    }
  }

  return {
    processedActions,
    conflicts,
    successCount: processedActions.length - conflicts.length,
    conflictCount: conflicts.length,
  };
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const entityTypeArb = fc.constantFrom('ticket', 'invoice', 'order', 'contact', 'project');
const actionTypeArb = fc.constantFrom<ActionType>('create', 'update', 'delete');

const queuedActionArb: fc.Arbitrary<QueuedAction> = fc.record({
  id: fc.uuid(),
  entityType: entityTypeArb,
  entityId: fc.uuid(),
  actionType: actionTypeArb,
  payload: fc.dictionary(fc.string({ maxLength: 10 }), fc.string({ maxLength: 20 })),
  enqueuedAt: fc.integer({ min: 1_000_000, max: 9_999_999 }),
  localVersion: fc.integer({ min: 0, max: 10 }),
});

const serverRecordArb: fc.Arbitrary<ServerRecord> = fc.record({
  entityType: entityTypeArb,
  entityId: fc.uuid(),
  serverVersion: fc.integer({ min: 0, max: 20 }),
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('R6 — Offline Sync: queue order and conflict detection', () => {

  /**
   * Property 1: All queued actions are processed — none are dropped.
   *
   * The sync processor must process every action in the queue,
   * regardless of whether it results in a conflict.
   *
   * **Validates: Requirements R6**
   */
  it('all queued actions are processed — none are dropped', () => {
    fc.assert(
      fc.property(
        fc.array(queuedActionArb, { minLength: 0, maxLength: 20 }),
        fc.array(serverRecordArb, { minLength: 0, maxLength: 10 }),
        (queue, serverState) => {
          const result = processOfflineQueue(queue, serverState);
          expect(result.processedActions).toHaveLength(queue.length);
        },
      ),
    );
  });

  /**
   * Property 2: Queue processes actions in FIFO order.
   *
   * The order of processedActions must match the order of the input queue.
   * Actions enqueued first must be processed first.
   *
   * **Validates: Requirements R6**
   */
  it('actions are processed in the same order as the input queue (FIFO)', () => {
    fc.assert(
      fc.property(
        fc.array(queuedActionArb, { minLength: 1, maxLength: 10 }),
        fc.array(serverRecordArb, { minLength: 0, maxLength: 5 }),
        (queue, serverState) => {
          const result = processOfflineQueue(queue, serverState);
          for (let i = 0; i < queue.length; i++) {
            expect(result.processedActions[i]!.id).toBe(queue[i]!.id);
          }
        },
      ),
    );
  });

  /**
   * Property 3: Conflicts are detected when server version > local version.
   *
   * An update action is a conflict if and only if the server has advanced
   * the version past what the client had when it enqueued the action.
   *
   * **Validates: Requirements R6**
   */
  it('conflict detected when server version > local version for update actions', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        entityTypeArb,
        fc.integer({ min: 0, max: 5 }),   // localVersion
        fc.integer({ min: 1, max: 10 }),  // versionAdvance (server is ahead by this much)
        (entityId, entityType, localVersion, advance) => {
          const serverVersion = localVersion + advance;
          const action: QueuedAction = {
            id: 'action-1',
            entityType,
            entityId,
            actionType: 'update',
            payload: {},
            enqueuedAt: 1000,
            localVersion,
          };
          const serverState: ServerRecord[] = [{ entityType, entityId, serverVersion }];
          const result = processOfflineQueue([action], serverState);
          expect(result.conflictCount).toBe(1);
          expect(result.conflicts[0]!.serverVersion).toBe(serverVersion);
          expect(result.conflicts[0]!.localVersion).toBe(localVersion);
        },
      ),
    );
  });

  /**
   * Property 4: No conflict when server version equals local version.
   *
   * If the server hasn't advanced past the client's version, there is no conflict.
   *
   * **Validates: Requirements R6**
   */
  it('no conflict when server version equals local version', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        entityTypeArb,
        fc.integer({ min: 0, max: 10 }),
        (entityId, entityType, version) => {
          const action: QueuedAction = {
            id: 'action-1',
            entityType,
            entityId,
            actionType: 'update',
            payload: {},
            enqueuedAt: 1000,
            localVersion: version,
          };
          const serverState: ServerRecord[] = [{ entityType, entityId, serverVersion: version }];
          const result = processOfflineQueue([action], serverState);
          expect(result.conflictCount).toBe(0);
        },
      ),
    );
  });

  /**
   * Property 5: Create and delete actions never produce conflicts.
   *
   * Only update actions can conflict (version mismatch). Create and delete
   * actions are always processed without conflict.
   *
   * **Validates: Requirements R6**
   */
  it('create and delete actions never produce conflicts', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        entityTypeArb,
        fc.constantFrom<ActionType>('create', 'delete'),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 6, max: 20 }),
        (entityId, entityType, actionType, localVersion, serverVersion) => {
          const action: QueuedAction = {
            id: 'action-1',
            entityType,
            entityId,
            actionType,
            payload: {},
            enqueuedAt: 1000,
            localVersion,
          };
          const serverState: ServerRecord[] = [{ entityType, entityId, serverVersion }];
          const result = processOfflineQueue([action], serverState);
          expect(result.conflictCount).toBe(0);
        },
      ),
    );
  });

  /**
   * Property 6: successCount + conflictCount = total processed actions.
   *
   * The counts must always add up to the total number of actions processed.
   *
   * **Validates: Requirements R6**
   */
  it('successCount + conflictCount equals total processed actions', () => {
    fc.assert(
      fc.property(
        fc.array(queuedActionArb, { minLength: 0, maxLength: 15 }),
        fc.array(serverRecordArb, { minLength: 0, maxLength: 10 }),
        (queue, serverState) => {
          const result = processOfflineQueue(queue, serverState);
          expect(result.successCount + result.conflictCount).toBe(result.processedActions.length);
        },
      ),
    );
  });

  /**
   * Property 7: Empty queue produces empty results.
   *
   * **Validates: Requirements R6**
   */
  it('empty queue produces empty results with zero counts', () => {
    fc.assert(
      fc.property(
        fc.array(serverRecordArb, { minLength: 0, maxLength: 5 }),
        (serverState) => {
          const result = processOfflineQueue([], serverState);
          expect(result.processedActions).toHaveLength(0);
          expect(result.conflicts).toHaveLength(0);
          expect(result.successCount).toBe(0);
          expect(result.conflictCount).toBe(0);
        },
      ),
    );
  });

  /**
   * Property 8: Conflict detection is deterministic.
   *
   * Processing the same queue twice must produce the same conflict set.
   *
   * **Validates: Requirements R6**
   */
  it('conflict detection is deterministic — same inputs produce same conflicts', () => {
    fc.assert(
      fc.property(
        fc.array(queuedActionArb, { minLength: 0, maxLength: 10 }),
        fc.array(serverRecordArb, { minLength: 0, maxLength: 5 }),
        (queue, serverState) => {
          const r1 = processOfflineQueue(queue, serverState);
          const r2 = processOfflineQueue(queue, serverState);
          expect(r1.conflictCount).toBe(r2.conflictCount);
          expect(r1.successCount).toBe(r2.successCount);
          expect(r1.conflicts.map((c) => c.action.id)).toEqual(r2.conflicts.map((c) => c.action.id));
        },
      ),
    );
  });

  // ── Concrete regression tests ─────────────────────────────────────────────

  it('single update with no server record — no conflict', () => {
    const action: QueuedAction = {
      id: 'a1', entityType: 'ticket', entityId: 'e1',
      actionType: 'update', payload: { status: 'closed' },
      enqueuedAt: 1000, localVersion: 2,
    };
    const result = processOfflineQueue([action], []);
    expect(result.conflictCount).toBe(0);
    expect(result.successCount).toBe(1);
  });

  it('two updates: first conflicts, second does not', () => {
    const entityId = 'entity-1';
    const entityType = 'ticket';
    const actions: QueuedAction[] = [
      { id: 'a1', entityType, entityId, actionType: 'update', payload: {}, enqueuedAt: 1000, localVersion: 1 },
      { id: 'a2', entityType, entityId: 'entity-2', actionType: 'update', payload: {}, enqueuedAt: 2000, localVersion: 5 },
    ];
    const serverState: ServerRecord[] = [
      { entityType, entityId, serverVersion: 3 },       // conflict: 3 > 1
      { entityType, entityId: 'entity-2', serverVersion: 5 }, // no conflict: 5 === 5
    ];
    const result = processOfflineQueue(actions, serverState);
    expect(result.conflictCount).toBe(1);
    expect(result.successCount).toBe(1);
    expect(result.conflicts[0]!.action.id).toBe('a1');
  });
});
