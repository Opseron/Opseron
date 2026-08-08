import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import api from "../lib/apiClient";
import type { RelationshipTypeDefinition, RelationshipRecord, RelationshipQuery, RelationshipServerDefinition } from "../lib/relationshipBridge";
import { RELATIONSHIP_TYPE_REGISTER, RELATIONSHIP_TYPE_UNREGISTER } from "../lib/relationshipBridge";

interface ExtendedTypeDefinition extends RelationshipTypeDefinition {
  moduleId: string;
}

interface RelationshipRegistryValue {
  registeredTypes: RelationshipTypeDefinition[];
  /** Server-backed relationship definitions (from GET /api/relationships/definitions) */
  definitions: RelationshipServerDefinition[];
  refreshDefinitions: () => Promise<void>;
  getRelationships: (query: RelationshipQuery) => Promise<RelationshipRecord[]>;
  link: (sourceType: string, sourceId: string, targetType: string, targetId: string, relationshipType: string, label?: string, metadata?: Record<string, unknown>) => Promise<RelationshipRecord>;
  unlink: (relationshipId: string) => Promise<void>;
  updateRelationship: (relationshipId: string, data: { label?: string; metadata?: Record<string, unknown> }) => Promise<RelationshipRecord>;
}

const RelationshipRegistryContext = createContext<RelationshipRegistryValue | null>(null);

export function RelationshipRegistryProvider({ children }: { children: React.ReactNode }) {
  const [registeredTypes, setRegisteredTypes] = useState<ExtendedTypeDefinition[]>([]);
  const [definitions, setDefinitions] = useState<RelationshipServerDefinition[]>([]);

  const refreshDefinitions = useCallback(async () => {
    try {
      const { data } = await api.get<RelationshipServerDefinition[] | { items?: RelationshipServerDefinition[] }>("/api/relationships/definitions");
      setDefinitions(Array.isArray(data) ? data : (data?.items ?? []));
    } catch {
      // definitions are non-critical; keep last-known state
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.get<RelationshipServerDefinition[] | { items?: RelationshipServerDefinition[] }>("/api/relationships/definitions")
      .then(({ data }) => {
        if (!cancelled) setDefinitions(Array.isArray(data) ? data : (data?.items ?? []));
      })
      .catch(() => {
        // definitions are non-critical; keep last-known state
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const detail = (ev as CustomEvent<{ moduleId: string; types: RelationshipTypeDefinition[] }>).detail;
      setRegisteredTypes((prev) => {
        const map = new Map(prev.map((t) => [t.type, t]));
        for (const type of detail.types) {
          map.set(type.type, { ...type, moduleId: detail.moduleId });
        }
        return Array.from(map.values());
      });
    };
    const onUnregister = (ev: Event) => {
      const { moduleId } = (ev as CustomEvent<{ moduleId: string }>).detail;
      setRegisteredTypes((prev) => prev.filter((t) => t.moduleId !== moduleId));
    };
    window.addEventListener(RELATIONSHIP_TYPE_REGISTER, onRegister);
    window.addEventListener(RELATIONSHIP_TYPE_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(RELATIONSHIP_TYPE_REGISTER, onRegister);
      window.removeEventListener(RELATIONSHIP_TYPE_UNREGISTER, onUnregister);
    };
  }, []);

  const getRelationships = useCallback(async (query: RelationshipQuery): Promise<RelationshipRecord[]> => {
    const params = new URLSearchParams();
    if (query.sourceType) params.set("sourceType", query.sourceType);
    if (query.sourceId) params.set("sourceId", query.sourceId);
    if (query.targetType) params.set("targetType", query.targetType);
    if (query.targetId) params.set("targetId", query.targetId);
    if (query.relationshipType) params.set("relationshipType", query.relationshipType);
    const { data } = await api.get<RelationshipRecord[] | { items?: RelationshipRecord[] }>(
      `/api/relationships?${params.toString()}`,
    );
    // GET /api/relationships returns an envelope { items, limit, offset, count }.
    // Normalize to a bare array so consumers (RelationshipPanel) can always .map().
    return Array.isArray(data) ? data : (data?.items ?? []);
  }, []);

  const link = useCallback(async (
    sourceType: string, sourceId: string,
    targetType: string, targetId: string,
    relationshipType: string,
    label?: string,
    metadata?: Record<string, unknown>,
  ): Promise<RelationshipRecord> => {
    const { data } = await api.post<RelationshipRecord>("/api/relationships", {
      sourceType, sourceId, targetType, targetId, relationshipType, label, metadata,
    });
    return data;
  }, []);

  const unlink = useCallback(async (relationshipId: string): Promise<void> => {
    await api.delete(`/api/relationships/${relationshipId}`);
  }, []);

  const updateRelationship = useCallback(async (
    relationshipId: string,
    data: { label?: string; metadata?: Record<string, unknown> },
  ): Promise<RelationshipRecord> => {
    const { data: result } = await api.patch<RelationshipRecord>(`/api/relationships/${relationshipId}`, data);
    return result;
  }, []);

  const value = useMemo(
    () => ({ registeredTypes, definitions, refreshDefinitions, getRelationships, link, unlink, updateRelationship }),
    [registeredTypes, definitions, refreshDefinitions, getRelationships, link, unlink, updateRelationship],
  );

  return <RelationshipRegistryContext.Provider value={value}>{children}</RelationshipRegistryContext.Provider>;
}

export function useRelationshipRegistry(): RelationshipRegistryValue {
  const ctx = useContext(RelationshipRegistryContext);
  if (!ctx) throw new Error("useRelationshipRegistry must be used within RelationshipRegistryProvider");
  return ctx;
}
