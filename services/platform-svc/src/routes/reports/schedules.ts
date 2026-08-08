import { Router, Request, Response } from "express";
import { pool } from "../../db.js";

const router = Router();

// Cron expression validation regex (5-field standard cron)
const CRON_REGEX = /^(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)$/;

// GET /schedules — list all schedules for the tenant
router.get("/schedules", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;

    const result = await pool.query(
      `SELECT * FROM reports_schedules WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId],
    );

    return res.json(result.rows);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /schedules — create a new report schedule
router.post("/schedules", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const body = req.body as {
      reportDefinitionId?: string;
      cronExpression?: string;
      recipients?: string[];
    };

    const missingFields: string[] = [];
    if (!body.reportDefinitionId) missingFields.push("reportDefinitionId");
    if (!body.recipients || body.recipients.length === 0) missingFields.push("recipients");
    if (missingFields.length > 0) {
      return res.status(422).json({ error: "VALIDATION_ERROR", fields: missingFields });
    }

    if (!body.cronExpression || !CRON_REGEX.test(body.cronExpression.trim())) {
      return res.status(422).json({ error: "INVALID_CRON", expression: body.cronExpression });
    }

    // Placeholder next run: 24 hours from now (full cron parser out of scope)
    const nextRunAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const result = await pool.query(
      `INSERT INTO reports_schedules (tenant_id, report_definition_id, cron_expression, recipients, is_enabled, next_run_at)
       VALUES ($1, $2, $3, $4, true, $5)
       RETURNING *`,
      [tenantId, body.reportDefinitionId, body.cronExpression.trim(), body.recipients, nextRunAt],
    );

    return res.status(201).json(result.rows[0]);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /schedules/:id — update an existing schedule
router.put("/schedules/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { id } = req.params;
    const body = req.body as {
      isEnabled?: boolean;
      cronExpression?: string;
      recipients?: string[];
    };

    if (body.cronExpression !== undefined) {
      if (!CRON_REGEX.test(body.cronExpression.trim())) {
        return res.status(422).json({ error: "INVALID_CRON", expression: body.cronExpression });
      }
    }

    // Build dynamic SET clause
    const setClauses: string[] = [];
    const params: unknown[] = [id, tenantId];

    if (body.isEnabled !== undefined) {
      params.push(body.isEnabled);
      setClauses.push(`is_enabled = $${params.length}`);
    }
    if (body.cronExpression !== undefined) {
      params.push(body.cronExpression.trim());
      setClauses.push(`cron_expression = $${params.length}`);
    }
    if (body.recipients !== undefined) {
      params.push(body.recipients);
      setClauses.push(`recipients = $${params.length}`);
    }

    if (setClauses.length === 0) {
      // Nothing to update — return current record
      const current = await pool.query(
        `SELECT * FROM reports_schedules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (current.rows.length === 0) {
        return res.status(404).json({ error: "NOT_FOUND" });
      }
      return res.json(current.rows[0]);
    }

    const result = await pool.query(
      `UPDATE reports_schedules SET ${setClauses.join(", ")} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      params,
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }

    return res.json(result.rows[0]);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

/*
 * Scheduled run logic (background simulation):
 *
 * In production, a cron runner (e.g., pg-cron or a separate worker) would call
 * POST /schedules/:id/run to trigger report generation and email delivery.
 * The endpoint below simulates this behaviour:
 *   1. Fetch the schedule and its report definition.
 *   2. Simulate report generation (log a message).
 *   3. Update lastRunAt to now and lastRunStatus to "success".
 *   4. On any error: set lastRunStatus to "failed" and schedule one retry after
 *      5 minutes. If the retry also fails, log an owner notification message.
 *      Email sending is out of scope.
 */

async function runSchedule(id: string, tenantId: string): Promise<void> {
  // Fetch schedule
  const schedResult = await pool.query(
    `SELECT * FROM reports_schedules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [id, tenantId],
  );
  if (schedResult.rows.length === 0) throw new Error("Schedule not found");

  const schedule = schedResult.rows[0] as { report_definition_id: string };

  // Fetch report definition
  const defResult = await pool.query(
    `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [schedule.report_definition_id, tenantId],
  );

  console.log(
    `[schedules] Running schedule ${id} for report definition ${schedule.report_definition_id}`,
    defResult.rows[0] ? `(name: ${(defResult.rows[0] as { name: string }).name})` : "(definition not found)",
  );

  // Simulate report generation — in production this would call the query engine
  // and email results to recipients.

  await pool.query(
    `UPDATE reports_schedules SET last_run_at = NOW(), last_run_status = 'success' WHERE id = $1`,
    [id],
  );
}

// POST /schedules/:id/run — internal endpoint to trigger a scheduled run
router.post("/schedules/:id/run", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const id = req.params["id"] as string;

  try {
    await runSchedule(id, tenantId);
    return res.json({ status: "triggered" });
  } catch (_err) {
    // Mark as failed
    try {
      await pool.query(
        `UPDATE reports_schedules SET last_run_at = NOW(), last_run_status = 'failed' WHERE id = $1 AND tenant_id = $2`,
        [id, tenantId],
      );
    } catch (_updateErr) {
      // best-effort
    }

    // Schedule one retry after 5 minutes
    setTimeout(async () => {
      try {
        await runSchedule(id, tenantId);
      } catch (retryErr) {
        // Retry also failed — notify owner (email out of scope)
        console.error(`Owner notification: schedule ${id} failed after retry`, retryErr);
        try {
          await pool.query(
            `UPDATE reports_schedules SET last_run_status = 'failed' WHERE id = $1 AND tenant_id = $2`,
            [id, tenantId],
          );
        } catch (_e) {
          // best-effort
        }
      }
    }, 5 * 60 * 1000);

    return res.json({ status: "triggered" });
  }
});

export default router;

// POST /internal/reports/deliver-scheduled — job-service calls this to trigger all due schedules for a tenant
router.post("/internal/reports/deliver-scheduled", async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.body as { tenantId?: string };
    if (!tenantId) {
      return res.status(400).json({ error: "tenantId required" });
    }

    // Find all enabled schedules that are due (next_run_at <= now)
    const result = await pool.query(
      `SELECT id FROM reports_schedules WHERE tenant_id = $1 AND is_enabled = true AND next_run_at <= NOW()`,
      [tenantId],
    );

    const scheduleIds: string[] = result.rows.map((r: { id: string }) => r.id);

    if (scheduleIds.length === 0) {
      return res.json({ triggered: 0 });
    }

    // Run each due schedule
    await Promise.allSettled(scheduleIds.map((id) => runSchedule(id, tenantId)));

    // Update next_run_at for triggered schedules (simple: +24h placeholder)
    await pool.query(
      `UPDATE reports_schedules SET next_run_at = NOW() + INTERVAL '24 hours' WHERE id = ANY($1::uuid[]) AND tenant_id = $2`,
      [scheduleIds, tenantId],
    );

    return res.json({ triggered: scheduleIds.length });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});
