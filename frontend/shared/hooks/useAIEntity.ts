import { useMemo } from "react";

export interface AIEntityContext {
  entityType: string | null;
  entityId: string | null;
  /** Extracted from URL pathname: /module/entity-type/id */
  pathname: string;
}

/**
 * Derive AI entity context from the current URL pathname.
 * Matches patterns like /leads/lead/123, /crm/accounts/abc.
 */
export function useAIEntity(): AIEntityContext {
  return useMemo(() => {
    const pathname = window.location.pathname;
    const segments = pathname.split("/").filter(Boolean);
    let entityType: string | null = null;
    let entityId: string | null = null;

    // Heuristic: /module/entity-type/:id or /module/:id
    if (segments.length >= 3) {
      entityType = segments[1];
      entityId = segments[2];
    } else if (segments.length === 2) {
      entityId = segments[1];
    }

    return { entityType, entityId, pathname };
  }, []);
}

export function useAIEntityContext(): AIEntityContext {
  return useAIEntity();
}
