import { Router, Request, Response } from "express";
import { jobsRouter } from "../../vendored/job-service/routes/index.js";
import { getQueues } from "../../scheduler.js";

const router = Router();

router.use("/", jobsRouter);

// ── Admin stats endpoint ──────────────────────────────────────────────────────
router.get("/admin/jobs", async (_req: Request, res: Response) => {
  const queues = getQueues();
  const stats = await Promise.all(
    queues.map(async (q) => {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        q.getWaitingCount(),
        q.getActiveCount(),
        q.getCompletedCount(),
        q.getFailedCount(),
        q.getDelayedCount(),
      ]);
      return { queue: q.name, waiting, active, completed, failed, delayed };
    }),
  );
  res.json({ queues: stats });
});

export default router;
