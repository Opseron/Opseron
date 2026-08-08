/**
 * Service Orchestration Hook
 * 
 * Separates service orchestration logic from UI concerns.
 * AppLayout should focus on rendering, not service management.
 * 
 * This hook handles:
 * - Service initialization and health monitoring
 * - Service dependency resolution
 * - Module loading state
 * - Error handling for service failures
 */

import { useState, useEffect, useCallback } from 'react';
import { useSelectedModules } from '@shared/hooks/useSelectedModules';

interface ServiceHealth {
  name: string;
  status: 'healthy' | 'degraded' | 'down';
  latencyMs: number;
}

interface OrchestrationState {
  isLoading: boolean;
  isInitialized: boolean;
  services: ServiceHealth[];
  errors: string[];
}

/**
 * Map of services that need to be initialized for each module
 */
const MODULE_SERVICE_DEPENDENCIES: Record<string, string[]> = {
  leads: ['lead-service', 'user-service'],
  crm: ['crm-service', 'user-service'],
  quotations: ['quotation-service', 'lead-service'],
  presales: ['presales-service'],
  finance: ['finance-service', 'commerce-service'],
  hr: ['hr-service'],
  marketing: ['marketing-service', 'lead-service'],
  projects: ['project-service'],
  tickets: ['ticket-service'],
  knowledge: ['knowledge-service'],
  service: ['service-service'],
  procurement: ['procurement-service', 'vendor-service'],
  mrp: ['mrp-service', 'procurement-service'],
  vendors: ['vendor-service'],
  commerce: ['commerce-service', 'catalog-service'],
  catalog: ['catalog-service'],
  reports: ['reports-service'],
  config: ['config-service'],
  developer: ['developer-service'],
  compliance: ['compliance-service'],
  workflow: ['workflow-service'],
  collab: ['collab-service'],
  integration: ['integration-service'],
  copilot: ['copilot-service'],
  file: ['file-service'],
};

export function useServiceOrchestration() {
  const { data: selectedModules } = useSelectedModules();
  const [state, setState] = useState<OrchestrationState>({
    isLoading: true,
    isInitialized: false,
    services: [],
    errors: [],
  });

  /**
   * Determine which services need to be initialized based on selected modules
   */
  const getRequiredServices = useCallback((): string[] => {
    const services = new Set<string>();
    
    const modules = Array.isArray(selectedModules) ? selectedModules : [];
    for (const module of modules) {
      const deps = MODULE_SERVICE_DEPENDENCIES[module];
      if (deps) {
        deps.forEach(s => services.add(s));
      }
    }
    
    return Array.from(services);
  }, [selectedModules]);

  /**
   * Initialize required services
   * This is called once on mount after auth is complete
   */
  const initializeServices = useCallback(async () => {
    const requiredServices = getRequiredServices();
    
    setState(prev => ({
      ...prev,
      isLoading: true,
      errors: [],
    }));

    try {
      // Check service health in parallel
      const healthChecks = await Promise.allSettled(
        requiredServices.map(async (serviceName) => {
          const start = Date.now();
          
          try {
            const response = await fetch(`/api/healthz`, {
              signal: AbortSignal.timeout(5000),
            });
            
            return {
              name: serviceName,
              status: response.ok ? 'healthy' as const : 'degraded' as const,
              latencyMs: Date.now() - start,
            };
          } catch {
            return {
              name: serviceName,
              status: 'down' as const,
              latencyMs: Date.now() - start,
            };
          }
        })
      );

      const services: ServiceHealth[] = healthChecks
        .filter((r): r is PromiseFulfilledResult<ServiceHealth> => r.status === 'fulfilled')
        .map(r => r.value);

      const errors = services
        .filter(s => s.status === 'down')
        .map(s => `Service ${s.name} is unavailable`);

      setState({
        isLoading: false,
        isInitialized: true,
        services,
        errors,
      });
    } catch (error) {
      setState(prev => ({
        ...prev,
        isLoading: false,
        errors: [`Failed to initialize services: ${error}`],
      }));
    }
  }, [getRequiredServices]);

  /**
   * Check if a specific service is available
   */
  const isServiceAvailable = useCallback((serviceName: string): boolean => {
    const service = state.services.find(s => s.name === serviceName);
    return service?.status === 'healthy' || service?.status === 'degraded';
  }, [state.services]);

  /**
   * Get critical errors that block the app
   */
  const getCriticalErrors = useCallback((): string[] => {
    const criticalServices = ['user-service', 'api-gateway'];
    return state.services
      .filter(s => criticalServices.includes(s.name) && s.status === 'down')
      .map(s => `Critical service ${s.name} is down`);
  }, [state.services]);

  /**
   * Retry failed services
   */
  const retryServices = useCallback(async () => {
    await initializeServices();
  }, [initializeServices]);

  useEffect(() => {
    // Services are initialized after auth completes
    // This is controlled by the parent component
  }, []);

  return {
    ...state,
    initializeServices,
    isServiceAvailable,
    getCriticalErrors,
    retryServices,
    requiredServices: getRequiredServices(),
  };
}