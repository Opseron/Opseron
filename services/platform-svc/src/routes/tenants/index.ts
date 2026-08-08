import { Router } from "express";
import { tenantRouter } from "./tenants.js";

const router = Router();
router.use("/", tenantRouter);
export default router;
