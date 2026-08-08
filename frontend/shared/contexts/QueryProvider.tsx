import React, { createContext, useContext, useMemo } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { appQueryClient } from "../lib/queryClient";

interface QueryContextValue {
  queryClient: typeof appQueryClient;
}

const QueryContext = createContext<QueryContextValue>({ queryClient: appQueryClient });

export function QueryProvider({ children, queryClient }: { children: React.ReactNode; queryClient?: typeof appQueryClient }) {
  const client = queryClient ?? appQueryClient;
  const value = useMemo(() => ({ queryClient: client }), [client]);
  return (
    <QueryContext.Provider value={value}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </QueryContext.Provider>
  );
}

export function useQueryClientContext() {
  return useContext(QueryContext);
}
