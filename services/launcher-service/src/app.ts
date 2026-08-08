import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";
import launcherRouter from "./routes/launcher.js";
import businessPacksRouter from "./routes/businessPacks.js";
import offlineSyncRouter from "./routes/offlineSync.js";
import sandboxRouter from "./routes/sandbox.js";
import commandsRouter from "./routes/commands.js";

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  transport: process.env["NODE_ENV"] !== "production"
    ? { target: "pino-pretty", options: { colorize: true } }
    : undefined,
  base: { service: "launcher-service" },
});

const app: Express = express();

app.use(pinoHttp({ logger }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json());

app.use(createObservabilityRouter('launcher-service'));
app.use(requestMetricsMiddleware('launcher-service'));

app.use("/", launcherRouter);
app.use("/", businessPacksRouter);
app.use("/", offlineSyncRouter);
app.use("/", sandboxRouter);
app.use("/", commandsRouter);

export default app;
