import { Router, Request, Response } from "express";
import { pool } from "../../db.js";

const router = Router();

/**
 * GET /reports/onboarding/completion-rate
 * Returns overall completion stats and per-step drop-off analysis.
 */
router.get("/onboarding/completion-rate", async (req: Request, res: Response) => {
  try {
    // Total and completed counts
    const summaryResult = await pool.query<{ total: number; completed: number }>(`
      SELECT
        COUNT(*)::int                                                    AS total,
        COUNT(*) FILTER (WHERE onboarding_status = 'completed')::int    AS completed
      FROM auth_tenants
    `);

    const { total, completed } = summaryResult.rows[0] ?? { total: 0, completed: 0 };
    const rate = total > 0 ? Math.round((completed / total) * 100) / 100 : 0;

    // Step-level drop-off: count tenants whose last completed step is each step id
    const dropOffResult = await pool.query<{ last_step: string | null; count: number }>(`
      SELECT
        onboarding_data->>'lastCompletedStep'  AS last_step,
        COUNT(*)::int                          AS count
      FROM auth_tenants
      WHERE onboarding_status != 'completed'
        AND onboarding_data IS NOT NULL
      GROUP BY onboarding_data->>'lastCompletedStep'
    `);

    const dropOffByStep: Record<string, number> = {};
    for (const row of dropOffResult.rows) {
      if (row.last_step) {
        dropOffByStep[row.last_step] = row.count;
      }
    }

    res.json({ total, completed, rate, dropOffByStep });
  } catch (err) {
    console.error("[onboarding/completion-rate] query failed:", err);
    res.status(500).json({ error: "Failed to fetch onboarding metrics" });
  }
});

export default router;
