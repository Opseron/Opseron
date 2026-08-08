/**
 * Safely unwraps API responses that may be either a plain array or a
 * paginated envelope ({ data, items, results, vendors, tickets, … }).
 *
 * Usage:
 *   const items = unwrapArray(rawData);
 */
export function unwrapArray<T>(
  data:
    | T[]
    | { data?: T[]; items?: T[]; results?: T[] }
    | Record<string, unknown>
    | undefined
    | null,
): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  // Try common envelope keys in priority order
  const d = data as Record<string, unknown>;
  for (const key of ["data", "items", "results", "records", "rows"]) {
    if (Array.isArray(d[key])) return d[key] as T[];
  }
  return [];
}
