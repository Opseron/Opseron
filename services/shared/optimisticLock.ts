/**
 * Optimistic lock conflict detection utility.
 * Used by PATCH/PUT routes to detect concurrent modification conflicts.
 */

export interface ConflictInfo {
  isConflict: true;
  serverVersion: Record<string, unknown>;
  clientUpdatedAt: string;
}

export interface NoConflict {
  isConflict: false;
}

export type LockCheckResult = ConflictInfo | NoConflict;

/**
 * Checks whether the submitted `updatedAt` is stale compared to the server record.
 *
 * @param currentRecord - The record as currently stored in the database (must have `updatedAt`)
 * @param submittedUpdatedAt - The `updatedAt` value submitted by the client (ISO string or Date)
 * @returns ConflictInfo if the server record is newer, NoConflict otherwise
 */
export function checkOptimisticLock(
  currentRecord: Record<string, unknown>,
  submittedUpdatedAt: string | Date | undefined | null
): LockCheckResult {
  // If no updatedAt submitted, skip the check (backwards-compatible)
  if (!submittedUpdatedAt) return { isConflict: false };

  const serverUpdatedAt = currentRecord["updatedAt"];
  if (!serverUpdatedAt) return { isConflict: false };

  const serverDate = serverUpdatedAt instanceof Date ? serverUpdatedAt : new Date(serverUpdatedAt as string);
  const clientDate = submittedUpdatedAt instanceof Date ? submittedUpdatedAt : new Date(submittedUpdatedAt);

  if (isNaN(serverDate.getTime()) || isNaN(clientDate.getTime())) return { isConflict: false };

  if (serverDate > clientDate) {
    return {
      isConflict: true,
      serverVersion: currentRecord,
      clientUpdatedAt: clientDate.toISOString(),
    };
  }

  return { isConflict: false };
}

/**
 * Builds the standard HTTP 409 conflict response body.
 */
export function buildConflictResponse(
  conflict: ConflictInfo,
  submittedData: Record<string, unknown>
): {
  error: "CONFLICT";
  message: string;
  serverVersion: Record<string, unknown>;
  clientVersion: Record<string, unknown>;
} {
  return {
    error: "CONFLICT",
    message: "Record was modified by another user",
    serverVersion: conflict.serverVersion,
    clientVersion: { updatedAt: conflict.clientUpdatedAt, ...submittedData },
  };
}
