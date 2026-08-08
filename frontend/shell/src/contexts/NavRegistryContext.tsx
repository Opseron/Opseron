import React, { createContext, useContext, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import type { NavRegistryGroup, NavRegistryContextValue, NavRegistryResponse } from "../types/nav";

const CACHE_KEY = "shell:nav:registry:cache";

/** Detect the current subdomain (e.g. "crm" from "crm.localhost") */
function detectSubdomain(): string {
  const parts = window.location.hostname.split(".");
  if (parts.length >= 2) {
    const sub = parts[0];
    if (sub && sub !== "localhost" && sub !== "www") return sub;
  }
  return "app";
}

const NavRegistryContext = createContext<NavRegistryContextValue>({
  groups: [],
  loading: false,
  error: false,
  fromCache: false,
  refetch: () => {} });

export function NavRegistryProvider({ children }: { children: React.ReactNode }) {
  const subdomain = detectSubdomain();

  const {
    data,
    isLoading,
    isError,
    refetch: queryRefetch } = useQuery<NavRegistryResponse>({
    // Key includes subdomain so each subdomain gets its own cache entry
    queryKey: ["nav", "registry", subdomain],
    queryFn: async () => {
      const response = await api.get<NavRegistryResponse>("/api/nav/registry", {
        headers: { "x-subdomain": subdomain } });
      // Cache successful result keyed by subdomain
      try {
        localStorage.setItem(`${CACHE_KEY}:${subdomain}`, JSON.stringify(response.data));
      } catch {
        // localStorage write failure is non-fatal
      }
      return response.data;
    },
    retry: 1 });

  // On fetch failure, try to read from cache
  let groups: NavRegistryGroup[] = [];
  let fromCache = false;

  if (isError) {
    try {
      const cached = localStorage.getItem(`${CACHE_KEY}:${subdomain}`);
      if (cached) {
        const parsed: NavRegistryResponse = JSON.parse(cached);
        groups = parsed.groups ?? [];
        fromCache = true;
      }
    } catch {
      // Cache read failure — groups stays empty
    }
  } else if (data) {
    groups = data.groups ?? [];
  }

  const refetch = useCallback(() => {
    queryRefetch();
  }, [queryRefetch]);

  return (
    <NavRegistryContext.Provider
      value={{
        groups,
        loading: isLoading,
        error: isError,
        fromCache,
        refetch }}
    >
      {children}
    </NavRegistryContext.Provider>
  );
}

export function useNavRegistry(): NavRegistryContextValue {
  return useContext(NavRegistryContext);
}
