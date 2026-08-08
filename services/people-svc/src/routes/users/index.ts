import { Router } from "express";
import usersRouter from "./users.js";
import searchRouter from "./search.js";

export { default as usersRouter } from "./users.js";
export { default as searchRouter } from "./search.js";

const router = Router();

router.use("/search", searchRouter);
router.use("/profiles", usersRouter);
router.use("/", usersRouter);

export default router;
