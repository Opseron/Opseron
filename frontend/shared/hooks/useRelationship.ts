import { useState, useCallback, useEffect, useMemo } from "react";
import { useRelationshipRegistry } from "../contexts/RelationshipRegistryContext";
import type { RelationshipRecord, RelationshipTypeDefinition } from "../lib/relationshipBridge";
import { usePermissions } from "./usePermissions";

export interface UseRelationshipOptions {
  sourceType: string;
  sourceId: string;
  relationshipType?: string;
  /** Auto-fetch on mount (default true) */
  autoFetch?: boolean;
}

export interface UseRelationshipReturn {
  relationships: RelationshipRecord[];
  loading: boolean;
  error: string | null;
  link: (targetType: string, targetId: string, relationshipType: string, label?: string, metadata?: Record<string, unknown>) => Promise<void>;
  unlink: (relationshipId: string) => Promise<void>;
  refresh: () => Promise<void>;
  /** Relationship type definitions that apply to this source type */
  availableTypes: RelationshipTypeDefinition[];
}

export function useRelationship({ sourceType, sourceId, relationshipType, autoFetch = true }: UseRelationshipOptions): UseRelationshipReturn {
  const { getRelationships, link: registryLink, unlink: registryUnlink, registeredTypes } = useRelationshipRegistry();
  const { can } = usePermissions();
  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableTypes = useMemo(
    () => registeredTypes.filter(
      (t) => t.sourceType === sourceType && (!t.requiredPermission || can(t.requiredPermission)),
    ),
    [registeredTypes, sourceType, can],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await getRelationships({ sourceType, sourceId, relationshipType });
      setRelationships(results);
    } catch (err) {
      setError((err as Error).message ?? "Failed to load relationships");
    } finally {
      setLoading(false);
    }
  }, [getRelationships, sourceType, sourceId, relationshipType]);

  useEffect(() => {
    if (autoFetch) refresh();
  }, [autoFetch, refresh]);

  const link = useCallback(
    async (targetType: string, targetId: string, relType: string, label?: string, metadata?: Record<string, unknown>) => {
      await registryLink(sourceType, sourceId, targetType, targetId, relType, label, metadata);
      await refresh();
    },
    [registryLink, sourceType, sourceId, refresh],
  );

  const unlink = useCallback(
    async (relationshipId: string) => {
      await registryUnlink(relationshipId);
      await refresh();
    },
    [registryUnlink, refresh],
  );

  return { relationships, loading, error, link, unlink, refresh, availableTypes };
}
