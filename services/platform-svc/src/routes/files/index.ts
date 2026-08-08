import { Router } from "express";
import { filesRouter } from "./files.js";
import { documentsRouter } from "./documents.js";

const router = Router();
router.use("/", filesRouter);
router.use("/documents", documentsRouter);
export default router;
