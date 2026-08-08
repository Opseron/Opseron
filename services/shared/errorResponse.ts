/**
 * Standardised error response helper.
 * REQ-ARCH-02 — all services must return errors in a consistent shape:
 * { "error": string, "code": string, "details": {} }
 */

import type { Response } from "express";

export interface ErrorResponseBody {
  error: string;
  code: string;
  details?: Record<string, unknown>;
}

/**
 * Sends a standardised JSON error response.
 *
 * @param res     - Express Response object
 * @param status  - HTTP status code (e.g. 400, 404, 500)
 * @param code    - Machine-readable error code (e.g. "NOT_FOUND", "VALIDATION_ERROR")
 * @param message - Human-readable error message
 * @param details - Optional additional context (validation errors, field names, etc.)
 */
export function errorResponse(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
): void {
  const body: ErrorResponseBody = { error: message, code };
  if (details !== undefined) body.details = details;
  res.status(status).json(body);
}
