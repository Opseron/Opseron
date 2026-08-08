import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import api from "@shared/lib/apiClient";
import { useNotificationStream } from "@shared/hooks/useNotificationStream";
import { useTrackRecent } from "@shared/components/layout/AppLauncher";
import { useOfflineQueue } from "../hooks/useOfflineQueue";
import { useServiceOrchestration } from "../hooks/useServiceOrchestration";

export function useShellServices(enabled: boolean): { 
  notificationCount: number;
  servicesReady: boolean | undefined;
  services: Array<{ name: string; status: string; latencyMs: number }> | undefined;
} {
  const { data: unreadData } = useQuery({
    queryKey: ["notifications", "count"],
    queryFn: () => api.get("/api/notifications/count").then((r) => r.data),
    refetchInterval: 30_000,
    enabled,
  });

  const { liveCount } = useNotificationStream();
  useTrackRecent();
  useOfflineQueue();

  const { isInitialized, initializeServices, isLoading, services } = useServiceOrchestration();

  useEffect(() => {
    if (enabled && !isInitialized) {
      initializeServices();
    }
  }, [enabled, isInitialized, initializeServices]);

  return {
    notificationCount: (unreadData?.count ?? 0) + liveCount,
    servicesReady: !isLoading && isInitialized,
    services,
  };
}