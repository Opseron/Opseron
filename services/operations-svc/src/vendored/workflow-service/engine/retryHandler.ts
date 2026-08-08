/**
 * Retry handler for the Workflow Engine.
 *
 * Retry policy:
 *   - Transient errors (network timeout, 5xx): retry up to 3 times with
 *     exponential backoff starting at 5 seconds (5s, 10s, 20s).
 *   - Permanent errors (4xx): no retry; mark execution failed immediately.
 *   - After retry exhaustion: mark execution failed; send failure notification
 *     to workflow owner with failed action name and error details.
 *
 * Requirements: 28.1, 28.2, 28.3, 28.4
 */

import type { ActionDefinition, ActionResult } from "./actionExecutors.js";

export const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 5_000;

/** Returns true for errors that warrant a retry (transient). */
export function isTransientError(error: string): boolean {
  // 4xx errors are permanent — no retry
  const permanentPattern = /HTTP 4\d\d/;
  if (permanentPattern.test(error)) return false;

  // Network timeouts, 5xx, and generic errors are transient
  return true;
}

/** Compute exponential backoff delay for a given attempt (1-indexed). */
export function backoffMs(attempt: number): number {
  return BASE_BACKOFF_MS * Math.pow(2, attempt - 1);
}

/** Sleep for the given number of milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RetryContext {
  workflowId: string;
  workflowOwnerId: string;
  tenantId: string;
  /** Called to send a failure notification to the workflow owner. */
  notifyOwner: (params: {
    workflowId: string;
    ownerId: string;
    failedActionName: string;
    errorMessage: string;
    attemptCount: number;
  }) => Promise<void>;
}

/**
 * Execute a single action with retry logic.
 *
 * - On transient error: retry up to MAX_RETRIES times with exponential backoff.
 * - On permanent error (4xx): fail immediately without retry.
 * - After exhaustion: send failure notification to workflow owner.
 *
 * @param executor  Function that executes the action and returns an ActionResult.
 * @param action    The action definition being executed.
 * @param ctx       Retry context (workflow metadata + notification callback).
 * @returns         The final ActionResult (may be failed after all retries).
 */
export async function executeWithRetry(
  executor: (action: ActionDefinition) => Promise<ActionResult>,
  action: ActionDefinition,
  ctx: RetryContext
): Promise<ActionResult> {
  let lastResult: ActionResult | null = null;
  let attempt = 0;

  while (attempt <= MAX_RETRIES) {
    attempt++;
    const result = await executor(action);

    if (result.status === "success") {
      return { ...result, attemptCount: attempt };
    }

    lastResult = { ...result, attemptCount: attempt };
    const errorMsg = result.errorMessage ?? "Unknown error";

    // Permanent error — fail immediately, no retry
    if (!isTransientError(errorMsg)) {
      console.warn(
        `[retry-handler] Permanent error on action "${action.name}" (attempt ${attempt}): ${errorMsg}`
      );
      await ctx.notifyOwner({
        workflowId: ctx.workflowId,
        ownerId: ctx.workflowOwnerId,
        failedActionName: action.name,
        errorMessage: errorMsg,
        attemptCount: attempt,
      });
      return lastResult;
    }

    // Transient error — retry if attempts remain
    if (attempt <= MAX_RETRIES) {
      const delay = backoffMs(attempt);
      console.warn(
        `[retry-handler] Transient error on action "${action.name}" (attempt ${attempt}/${MAX_RETRIES}), ` +
          `retrying in ${delay}ms: ${errorMsg}`
      );
      await sleep(delay);
    }
  }

  // Retry exhaustion — notify owner
  const finalError = lastResult?.errorMessage ?? "Unknown error after retry exhaustion";
  console.error(
    `[retry-handler] Action "${action.name}" failed after ${MAX_RETRIES} retries: ${finalError}`
  );
  await ctx.notifyOwner({
    workflowId: ctx.workflowId,
    ownerId: ctx.workflowOwnerId,
    failedActionName: action.name,
    errorMessage: finalError,
    attemptCount: attempt - 1,
  });

  return lastResult!;
}
