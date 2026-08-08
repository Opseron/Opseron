import { Request, Response } from "express";
import pino from "pino";

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  base: { service: "error-handler" },
});

export interface ErrorContext {
  req: Request;
  res: Response;
  operation: string;
  service: string;
  tenantId?: string;
  userId?: string;
}

export function handleError(error: unknown, context: ErrorContext): void {
  const { req, res, operation, service, tenantId, userId } = context;
  
  // Extract error details
  let errorMessage = "Unknown error";
  let errorCode = "INTERNAL_ERROR";
  let statusCode = 500;
  let errorDetails: Record<string, unknown> = {};

  if (error instanceof Error) {
    errorMessage = error.message;
    errorDetails = {
      name: error.name,
      stack: error.stack,
    };

    // Handle specific database errors
    if (error.message.includes("column") && error.message.includes("does not exist")) {
      errorCode = "DATABASE_SCHEMA_ERROR";
      errorMessage = "Database schema mismatch - column does not exist";
      statusCode = 500;
    } else if (error.message.includes("relation") && error.message.includes("does not exist")) {
      errorCode = "DATABASE_SCHEMA_ERROR";
      errorMessage = "Database schema mismatch - table does not exist";
      statusCode = 500;
    } else if (error.message.includes("connection") || error.message.includes("ECONNREFUSED")) {
      errorCode = "DATABASE_CONNECTION_ERROR";
      errorMessage = "Database connection failed";
      statusCode = 503;
    } else if (error.message.includes("timeout")) {
      errorCode = "DATABASE_TIMEOUT_ERROR";
      errorMessage = "Database operation timed out";
      statusCode = 504;
    } else if (error.message.includes("permission denied") || error.message.includes("authentication failed")) {
      errorCode = "DATABASE_AUTH_ERROR";
      errorMessage = "Database authentication failed";
      statusCode = 503;
    } else if (error.message.includes("duplicate key") || error.message.includes("unique constraint")) {
      errorCode = "DUPLICATE_RESOURCE";
      errorMessage = "Resource already exists";
      statusCode = 409;
    } else if (error.message.includes("foreign key constraint")) {
      errorCode = "INVALID_REFERENCE";
      errorMessage = "Referenced resource does not exist";
      statusCode = 400;
    } else if (error.message.includes("not null constraint")) {
      errorCode = "MISSING_REQUIRED_FIELD";
      errorMessage = "Required field is missing";
      statusCode = 400;
    }
  }

  // Log the error with full context
  logger.error({
    error: {
      message: errorMessage,
      code: errorCode,
      details: errorDetails,
    },
    context: {
      service,
      operation,
      tenantId,
      userId,
      method: req.method,
      path: req.path,
      query: req.query,
      headers: {
        "user-agent": req.headers["user-agent"],
        "x-tenant-id": req.headers["x-tenant-id"],
        "x-user-id": req.headers["x-user-id"],
        "x-branch-id": req.headers["x-branch-id"],
      },
    },
  }, `${service} error in ${operation}`);

  // Return appropriate error response
  if (res.headersSent) {
    // Response already sent, can't send another
    return;
  }

  const errorResponse = {
    error: errorCode,
    message: errorMessage,
    service,
    operation,
    timestamp: new Date().toISOString(),
    ...(process.env["NODE_ENV"] !== "production" && {
      details: errorDetails,
    }),
  };

  res.status(statusCode).json(errorResponse);
}

export function createErrorHandler(service: string) {
  return (operation: string) => {
    return (req: Request, res: Response) => {
      return (error: unknown) => {
        handleError(error, {
          req,
          res,
          operation,
          service,
          tenantId: req.headers["x-tenant-id"] as string,
          userId: req.headers["x-user-id"] as string,
        });
      };
    };
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function asyncHandler(service: string, operation: string, handler: (req: Request, res: Response) => Promise<any>) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await handler(req, res);
    } catch (error) {
      handleError(error, {
        req,
        res,
        operation,
        service,
        tenantId: req.headers["x-tenant-id"] as string,
        userId: req.headers["x-user-id"] as string,
      });
    }
  };
}

export function validateTenantId(req: Request, res: Response): string | null {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) {
    res.status(400).json({
      error: "MISSING_TENANT_ID",
      message: "Missing x-tenant-id header",
      timestamp: new Date().toISOString(),
    });
    return null;
  }
  return tenantId;
}

export function validateUserId(req: Request, res: Response): string | null {
  const userId = req.headers["x-user-id"] as string;
  if (!userId) {
    res.status(401).json({
      error: "MISSING_USER_ID",
      message: "Missing x-user-id header - authentication required",
      timestamp: new Date().toISOString(),
    });
    return null;
  }
  return userId;
}