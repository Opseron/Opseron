import { useState, useEffect, useRef, useCallback } from "react";
import { useAIEntity } from "./useAIEntity";
import type { InsightCardProps } from "../ui-kit/patterns/InsightCard";

export interface AIEntityInsight {
  id: string;
  title: string;
  body: string;
  confidence?: number;
  actions?: InsightCardProps["actions"];
  dismissKey?: string;
}

export interface UseAIEntityInsightOptions {
  /** Polling interval in ms (default: 30000 — 30s) */
  pollInterval?: number;
  /** API endpoint for insights */
  endpoint?: string;
  /** Maximum insights to show */
  maxInsights?: number;
  /** Enable/disable polling */
  enabled?: boolean;
}

type InsightStatus = "idle" | "loading" | "success" | "error";

/**
 * Polls for AI-generated insights about the current entity.
 */
export function useAIEntityInsight(options: UseAIEntityInsightOptions = {}) {
  const {
    pollInterval = 30000,
    endpoint = "/api/ai/insights",
    maxInsights = 5,
    enabled = true,
  } = options;

  const { entityType, entityId } = useAIEntity();
  const [insights, setInsights] = useState<AIEntityInsight[]>([]);
  const [status, setStatus] = useState<InsightStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const hasEntity = Boolean(entityType && entityId);

  const fetchInsights = useCallback(async () => {
    if (!hasEntity) return;
    setStatus("loading");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, entityId, maxInsights }),
      });
      if (!res.ok) throw new Error(`Insight request failed (${res.status})`);
      const data: AIEntityInsight[] = await res.json();
      setInsights(data.slice(0, maxInsights));
      setStatus("success");
      setError(null);
    } catch (err) {
      setStatus("error");
      setError((err as Error).message);
    }
  }, [entityType, entityId, endpoint, maxInsights, hasEntity]);

  useEffect(() => {
    if (!enabled || !hasEntity) {
      setInsights([]);
      setStatus("idle");
      return;
    }

    fetchInsights();

    intervalRef.current = setInterval(fetchInsights, pollInterval);
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, hasEntity, pollInterval, fetchInsights]);

  const dismissInsight = useCallback((insightId: string) => {
    setInsights((prev) => prev.filter((i) => i.id !== insightId));
  }, []);

  const refresh = useCallback(() => {
    fetchInsights();
  }, [fetchInsights]);

  return { insights, status, error, dismissInsight, refresh };
}
