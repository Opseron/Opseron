import { Router } from "express";
import { chatRouter, agentsRouter, crmAgentsRouter, erpAgentsRouter } from "../../vendored/copilot-service/routes/index.js";

const router = Router();

router.use("/", chatRouter);
router.use("/agents", agentsRouter);
router.use("/crm", crmAgentsRouter);
router.use("/erp", erpAgentsRouter);

export default router;
