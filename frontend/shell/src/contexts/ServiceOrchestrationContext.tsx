/**
 * Service Orchestration Context
 * 
 * Provides a clean API for AppLayout to consume service orchestration
 * without coupling to the implementation details.
 * 
 * AppLayout should use this context instead of managing services directly.
 */

import React, { createContext, useContext, type ReactNode } from 'react';
import { useServiceOrchestration } from '../hooks/useServiceOrchestration';

interface ServiceOrchestrationContextValue {
  isLoading: boolean;
  isInitialized: boolean;
  errors: string[];
  initializeServices: () => Promise<void>;
  retryServices: () => Promise<void>;
}

const ServiceOrchestrationContext = createContext<ServiceOrchestrationContextValue | null>(null);

interface ServiceOrchestrationProviderProps {
  children: ReactNode;
}

export function ServiceOrchestrationProvider({ children }: ServiceOrchestrationProviderProps) {
  const orchestration = useServiceOrchestration();
  
  return (
    <ServiceOrchestrationContext.Provider value={orchestration}>
      {children}
    </ServiceOrchestrationContext.Provider>
  );
}

export function useServiceOrchestrationContext() {
  const context = useContext(ServiceOrchestrationContext);
  
  if (!context) {
    throw new Error(
      'useServiceOrchestrationContext must be used within a ServiceOrchestrationProvider'
    );
  }
  
  return context;
}