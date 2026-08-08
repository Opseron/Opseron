import { Router, Request, Response } from "express";
import { eq, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { integrationDeliveryLogsTable } from "../../schema/index.js";
import { connectorsRouter, microsoft365Router, salesforceRouter, aiRouter, pipelinesRouter, stripeRouter, discordRouter, telegramRouter, whatsappRouter, gmailRouter } from "../../vendored/integration-service/routes/index.js";

const router = Router();

router.use("/connectors", connectorsRouter);
router.use("/microsoft365", microsoft365Router);
router.use("/salesforce", salesforceRouter);
router.use("/ai", aiRouter);
router.use("/pipelines", pipelinesRouter);
router.use("/stripe", stripeRouter);
router.use("/discord", discordRouter);
router.use("/telegram", telegramRouter);
router.use("/whatsapp", whatsappRouter);
router.use("/gmail", gmailRouter);

// ── Delivery logs ─────────────────────────────────────────────────────────────
router.get("/delivery-logs", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 200);
    const logs = await db
      .select()
      .from(integrationDeliveryLogsTable)
      .where(eq(integrationDeliveryLogsTable.tenantId, tenantId))
      .orderBy(desc(integrationDeliveryLogsTable.deliveredAt))
      .limit(limit);
    res.json(logs);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

export default router;
