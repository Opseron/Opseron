/**
 * Ensures a value is an array. If not, returns empty array.
 * Use this before calling .map() to prevent runtime errors.
 */
export function ensureArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Safe map that handles non-array values gracefully
 */
export function safeMap<T, U>(
  data: unknown,
  mapper: (item: T, index: number, array: T[]) => U
): U[] {
  return Array.isArray(data) ? data.map(mapper) : [];
}
