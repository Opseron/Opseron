import pino from "pino";

export const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "req.headers.x-api-key",
      "req.body.password",
      "req.body.token",
      "req.body.refreshToken",
      "req.body.accessToken",
      "*.password",
      "*.token",
      "*.refreshToken",
      "*.accessToken",
      "*.authorization",
    ],
    censor: "[REDACTED]",
  },
  transport:
    process.env["NODE_ENV"] !== "production"
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,
});
