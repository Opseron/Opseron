import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";
import workflowsRouter from "./routes/workflows.js";
import internalRouter from "./routes/internal.js";
import internalEventsRouter from "./routes/internalEvents.js";
import internalRulesSeedRouter from "./routes/internalRulesSeed.js";
import { dlqRouter } from "./routes/dlq.js";

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  transport: process.env["NODE_ENV"] !== "production" ? { target: "pino-pretty", options: { colorize: true } } : undefined,
  base: { service: "workflow-service" },
});

const app: Express = express();
app.use(pinoHttp({ logger }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "4mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(createObservabilityRouter('workflow-service'));
app.use(requestMetricsMiddleware('workflow-service'));
app.use("/workflows", workflowsRouter);
app.use("/internal", internalRouter);
app.use("/internal", internalEventsRouter);
app.use("/internal", internalRulesSeedRouter);
app.use("/internal/events/dlq", dlqRouter);

export default app;
