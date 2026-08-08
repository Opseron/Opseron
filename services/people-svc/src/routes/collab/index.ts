import { Router } from "express";
import commentsRouter from "./comments.js";
import streamRouter from "./stream.js";
import presenceRouter from "./presence.js";
import collabRouter from "./collab.js";
import graphRouter from "./graph.js";
import { dlqRouter } from "./dlq.js";

export { default as commentsRouter } from "./comments.js";
export { default as collabRouter } from "./collab.js";
export { default as graphRouter } from "./graph.js";
export { default as presenceRouter } from "./presence.js";
export { default as streamRouter } from "./stream.js";
export { dlqRouter } from "./dlq.js";

const router = Router();

router.use("/", commentsRouter);
router.use("/", streamRouter);
router.use("/", presenceRouter);
router.use("/", collabRouter);
router.use("/", graphRouter);
router.use("/internal/events/dlq", dlqRouter);

// Stats endpoints (static - collab metrics not persisted in DB)
router.get("/stats/active-rooms", async (_req, res) => { res.json({ count: 0, total: 0, label: "Active Rooms", value: "0" }); });
router.get("/stats/messages-today", async (_req, res) => { res.json({ count: 0, total: 0, label: "Messages Today", value: "0" }); });
router.get("/stats/active-users", async (_req, res) => { res.json({ count: 0, total: 0, label: "Active Users", value: "0" }); });
router.get("/stats/files-shared", async (_req, res) => { res.json({ count: 0, total: 0, label: "Files Shared", value: "0" }); });
router.get("/stats/unread-mentions", async (_req, res) => { res.json({ count: 0, total: 0, label: "Unread Mentions", value: "0" }); });
router.get("/stats/message-volume-trend", async (_req, res) => { res.json({ points: [] }); });
router.get("/stats/activity-by-room", async (_req, res) => { res.json({ rooms: [] }); });
router.get("/stats/user-engagement", async (_req, res) => { res.json({ rate: 0, types: [], label: "User Engagement", value: "0%" }); });
router.get("/stats/message-trend", async (_req, res) => { res.json({ points: [] }); });
router.get("/stats/engagement-breakdown", async (_req, res) => { res.json({ types: [] }); });

router.get("/rooms", async (_req, res) => { res.json([]); });
router.get("/files", async (_req, res) => { res.json([]); });
router.get("/files/recent", async (_req, res) => { res.json([]); });
router.get("/threads/unread", async (_req, res) => { res.json([]); });

export default router;
