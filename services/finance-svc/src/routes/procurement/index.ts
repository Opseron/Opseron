import { Router, Request, Response } from 'express';
import { pool } from '../../db.js';

const router = Router();

import { purchaseRequestsRouter } from '../../../src/vendored/procurement-service/routes/purchaseRequests.js';
import { purchaseOrdersRouter as procurementPurchaseOrdersRouter } from '../../../src/vendored/procurement-service/routes/purchaseOrders.js';
import { goodsReceiptsRouter } from '../../../src/vendored/procurement-service/routes/goodsReceipts.js';
import { inventoryRouter } from '../../../src/vendored/procurement-service/routes/inventory.js';
import { demandForecastsRouter } from '../../../src/vendored/procurement-service/routes/demandForecasts.js';
import { shipmentsRouter } from '../../../src/vendored/procurement-service/routes/shipments.js';
import { vendorPricelistsRouter } from '../../../src/vendored/procurement-service/routes/vendorPricelists.js';
import { internalRouter as procurementInternalRouter } from '../../../src/vendored/procurement-service/routes/internal.js';
import { internalStatsRouter } from '../../../src/vendored/procurement-service/routes/internalStats.js';
import { landedCostsRouter } from '../../../src/vendored/procurement-service/routes/landedCosts.js';
import { warehousesRouter } from '../../../src/vendored/procurement-service/routes/warehouses.js';
import { rfqRouter } from '../../../src/vendored/procurement-service/routes/rfq.js';
import { vendorEvaluationsRouter } from '../../../src/vendored/procurement-service/routes/vendorEvaluations.js';
import { threeWayMatchRouter } from '../../../src/vendored/procurement-service/routes/threeWayMatch.js';
import { dlqRouter as procurementDlqRouter } from '../../../src/vendored/procurement-service/routes/dlq.js';
import { traceabilityRouter } from '../../../src/vendored/procurement-service/routes/traceability.js';
import { hasModuleAccess, requirePermission } from '@Opseron/shared/middleware/requirePermission.js';

const tid = (req: Request) => req.headers['x-tenant-id'] as string;

// P1: the write guard in the vendored procurement-service/app.ts is dead code —
// the consolidated server mounts this router directly. Lift it here so
// state-changing procurement routes keep requiring write/delete permission.
const procurementWriteGuard = requirePermission('procurement_orders', 'write');
router.use((req, res, next) => {
  if (req.path.startsWith('/internal')) return next();
  if (req.method === 'OPTIONS' || req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.method === 'POST' || req.method === 'PATCH') {
    return procurementWriteGuard(req, res, next);
  }
  if (req.method === 'DELETE') {
    return requirePermission('procurement_orders', 'delete')(req, res, next);
  }
  next();
});

router.get('/search', async (req: Request, res: Response) => {
  try {
    if (req.headers['x-user-role'] !== 'admin' && hasModuleAccess(req.headers['x-module-roles'] as string | undefined, 'procurement') === false) { res.json([]); return; }
    const q = String(req.query['q'] ?? '').trim();
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '5'), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const branchId = req.headers['x-branch-id'] as string | undefined;
    const params: (string | number)[] = [tid(req)];
    let sql = 'SELECT id, po_number AS name, status FROM procurement_purchase_orders WHERE tenant_id = $1';
    if (branchId) {
      params.push(branchId);
      sql += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
    }
    params.push(pattern);
    sql += ` AND po_number ILIKE $${params.length} ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);
    const poResult = await pool.query(sql, params);
    const items = (poResult.rows as Array<{ id: string; name: string; status: string }>).map(r => ({
      id: r.id, type: 'purchase_order', title: r.name, subtitle: r.status, status: r.status, url: `/procurement/purchase-orders/${r.id}`,
    }));
    res.json(items);
  } catch { res.json([]); }
});

router.get('/stats', async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT status, COUNT(*)::int AS count FROM procurement_purchase_orders WHERE tenant_id = $1 GROUP BY status`, [tid(req)]);
    const open = result.rows.filter((r: { status: string }) => r.status !== 'cancelled' && r.status !== 'received').reduce((s: number, r: { count: number }) => s + r.count, 0);
    res.json({ active: open, open, label: 'Open POs', value: String(open) });
  } catch { res.json({ active: 0, open: 0, label: 'Open POs', value: '0' }); }
});

router.get('/stats/spend', async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT COALESCE(SUM(total::numeric), 0) AS total FROM procurement_purchase_orders WHERE tenant_id = $1 AND status != 'cancelled'`, [tid(req)]);
    const total = parseFloat(result.rows[0]?.total ?? '0');
    res.json({ thisMonth: total, total, label: 'Total Spend', value: String(total) });
  } catch { res.json({ thisMonth: 0, total: 0, label: 'Total Spend', value: '0' }); }
});

router.get('/stats/savings', async (req: Request, res: Response) => {
  res.json({ savings: 0, total: 0, label: 'Savings', value: '0' });
});

router.get('/stats/cycle-time', async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT AVG(EXTRACT(EPOCH FROM (updated_at - created_at)) / 86400)::float AS avg_days FROM procurement_purchase_orders WHERE tenant_id = $1 AND status IN ('received', 'acknowledged')`, [tid(req)]);
    const avgDays = parseFloat(result.rows[0]?.avg_days ?? '7').toFixed(1);
    res.json({ avgDays: parseFloat(avgDays), cycleTime: parseFloat(avgDays), label: 'Cycle Time', value: `${avgDays}d` });
  } catch { res.json({ avgDays: 7, cycleTime: 7, label: 'Cycle Time', value: '7d' }); }
});

router.get('/stats/supplier-on-time', async (req: Request, res: Response) => {
  res.json({ rate: 95, label: 'On-Time Delivery', value: '95%' });
});

router.get('/stats/top-suppliers', async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT vendor_id AS id, COUNT(*)::int AS order_count, COALESCE(SUM(total::numeric), 0) AS total_spend FROM procurement_purchase_orders WHERE tenant_id = $1 GROUP BY vendor_id ORDER BY total_spend DESC LIMIT 5`, [tid(req)]);
    const suppliers = result.rows.map((r: { id: string; order_count: number; total_spend: string }) => ({ id: r.id, name: r.id, orderCount: r.order_count, totalSpend: parseFloat(r.total_spend), spend: parseFloat(r.total_spend) }));
    res.json({ suppliers });
  } catch { res.json({ suppliers: [] }); }
});

router.get('/orders/pending-approval', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '5'), 10), 50);
    const result = await pool.query(`SELECT * FROM procurement_purchase_orders WHERE tenant_id = $1 AND status = 'draft' ORDER BY created_at ASC LIMIT $2`, [tid(req), limit]);
    const items = result.rows.map((r: Record<string, unknown>) => ({ ...r, vendorName: r.vendor_id }));
    res.json(items);
  } catch { res.json([]); }
});

router.get('/orders/overdue', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '5'), 10), 50);
    const result = await pool.query(`SELECT * FROM procurement_purchase_orders WHERE tenant_id = $1 AND status NOT IN ('received', 'cancelled') ORDER BY updated_at ASC LIMIT $2`, [tid(req), limit]);
    const items = result.rows.map((r: Record<string, unknown>) => ({ ...r, vendorName: r.vendor_id }));
    res.json(items);
  } catch { res.json([]); }
});

router.use('/purchase-requests', purchaseRequestsRouter);
router.use('/purchase-orders', procurementPurchaseOrdersRouter);
router.use('/purchase-orders/:id/goods-receipts', goodsReceiptsRouter);
router.use('/inventory', inventoryRouter);
router.use('/demand-forecasts', demandForecastsRouter);
router.use('/shipments', shipmentsRouter);
router.use('/vendor-pricelists', vendorPricelistsRouter);
router.use('/internal', procurementInternalRouter);
router.use('/internal', internalStatsRouter);
router.use('/landed-costs', landedCostsRouter);
router.use('/warehouses', warehousesRouter);
router.use('/rfq', rfqRouter);
router.use('/rfqs', rfqRouter);
router.use('/vendors/:id/evaluations', vendorEvaluationsRouter);
router.use('/three-way-match', threeWayMatchRouter);
router.use('/internal/events/dlq', procurementDlqRouter);
router.use('/traceability', traceabilityRouter);

export default router;
