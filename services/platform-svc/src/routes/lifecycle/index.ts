import { Router } from 'express';
import { z } from 'zod';
import { errorResponse } from '@Opseron/shared/errorResponse.js';
import { pool } from '../../db.js';
import { STATE_MACHINES, RecycleBinService, TimeTravelService } from '@Opseron/shared/lifecycle/index.js';

export const lifecycleRouter = Router();

const recycleBin = new RecycleBinService(pool);
const timeTravel = new TimeTravelService(pool, 'auth_audit_logs');

function getTenantId(req: { headers: Record<string, string | string[] | undefined>; query: Record<string, unknown> }): string | null {
  const qv = req.query['tenantId'];
  return (req.headers['x-tenant-id'] as string) || (typeof qv === 'string' ? qv : null) || null;
}

const transitionSchema = z.object({
  currentState: z.string().min(1),
  targetState: z.string().min(1),
  permissions: z.array(z.string()).optional(),
  metadata: z.record(z.unknown()).optional(),
});

lifecycleRouter.post('/state-machine/:entityType/transition', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const machine = STATE_MACHINES[req.params['entityType']];
  if (!machine) {
    errorResponse(res, 404, 'UNKNOWN_ENTITY_TYPE', `No state machine for entity type: ${req.params['entityType']}`);
    return;
  }

  const userId = (req.headers['x-user-id'] as string) || 'system';
  const parsed = transitionSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  try {
    const newState = await machine.transition(parsed.data.currentState, parsed.data.targetState, {
      userId,
      tenantId,
      sessionId: (req.headers['x-session-id'] as string) || '',
      permissions: parsed.data.permissions,
      metadata: { entityId: req.query['entityId'], ...parsed.data.metadata },
    });
    res.json({ state: newState });
  } catch (err) {
    errorResponse(res, 422, 'TRANSITION_FAILED', (err as Error).message);
  }
});

lifecycleRouter.get('/state-machine/:entityType/:state/available', async (req, res) => {
  const machine = STATE_MACHINES[req.params['entityType']];
  if (!machine) {
    errorResponse(res, 404, 'UNKNOWN_ENTITY_TYPE', `No state machine for entity type: ${req.params['entityType']}`);
    return;
  }

  const context = {
    userId: (req.headers['x-user-id'] as string) || '',
    tenantId: getTenantId(req) || '',
    permissions: (req.query['permissions'] as string)?.split(',') || undefined,
  };

  const available = machine.getAvailableTransitions(req.params['state'], context);
  res.json({ transitions: available });
});

lifecycleRouter.get('/recycle-bin', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    const entityType = req.query['entityType'] as string | undefined;
    const items = await recycleBin.list(tenantId, entityType);
    const total = await recycleBin.count(tenantId);
    res.json({ items, total });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to list recycle bin', { err: String(err) });
  }
});

lifecycleRouter.post('/recycle-bin/:id/restore', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    const userId = (req.headers['x-user-id'] as string) || 'system';
    const data = await recycleBin.restore(req.params['id'], tenantId, userId);
    if (!data) {
      errorResponse(res, 404, 'NOT_FOUND', 'Item not found in recycle bin');
      return;
    }
    res.json({ restored: true, data });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to restore item', { err: String(err) });
  }
});

lifecycleRouter.delete('/recycle-bin/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    await recycleBin.permanentlyDelete(req.params['id'], tenantId);
    res.json({ success: true });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to permanently delete', { err: String(err) });
  }
});

lifecycleRouter.post('/recycle-bin/empty', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    const purged = await recycleBin.emptyBin(tenantId);
    res.json({ purged });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to empty bin', { err: String(err) });
  }
});

lifecycleRouter.get('/time-travel/:entityType/:entityId', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const atParam = req.query['at'] as string;
  const pointInTime = atParam ? new Date(atParam) : new Date();

  try {
    const state = await timeTravel.getStateAt(req.params['entityType'], req.params['entityId'], pointInTime);
    if (!state) {
      res.json({ state: null, entityType: req.params['entityType'], entityId: req.params['entityId'], pointInTime: pointInTime.toISOString() });
      return;
    }
    res.json({ state, entityType: req.params['entityType'], entityId: req.params['entityId'], pointInTime: pointInTime.toISOString() });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to query time-travel state', { err: String(err) });
  }
});

lifecycleRouter.get('/time-travel/:entityType/:entityId/changes', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const fromParam = req.query['from'] as string;
  const toParam = req.query['to'] as string;

  if (!fromParam || !toParam) {
    errorResponse(res, 400, 'MISSING_PARAMS', 'from and to query params are required');
    return;
  }

  try {
    const changes = await timeTravel.getChangesBetween(
      req.params['entityType'],
      req.params['entityId'],
      new Date(fromParam),
      new Date(toParam),
    );
    res.json({ changes, from: fromParam, to: toParam });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to query changes', { err: String(err) });
  }
});

lifecycleRouter.get('/time-travel/:entityType/:entityId/timeline', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    const timeline = await timeTravel.getTimeline(req.params['entityType'], req.params['entityId']);
    res.json({ timeline });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to query timeline', { err: String(err) });
  }
});
