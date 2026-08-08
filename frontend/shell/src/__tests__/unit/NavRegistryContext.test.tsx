import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavRegistryProvider, useNavRegistry } from "../../contexts/NavRegistryContext";
import type { NavRegistryResponse } from "../../types/nav";

// Mock the api client
vi.mock("@shared/lib/apiClient", () => ({
  default: {
    get: vi.fn() } }));

import api from "@shared/lib/apiClient";

const CACHE_KEY = "shell:nav:registry:cache";
// NavRegistryContext namespaces the cache per subdomain; in jsdom the
// hostname is "localhost", so detectSubdomain() resolves to "app".
const SUBDOMAIN_CACHE_KEY = `${CACHE_KEY}:app`;

const mockRegistry: NavRegistryResponse = {
  groups: [
    {
      groupId: "sales",
      label: "Sales",
      sortOrder: 1,
      items: [
        {
          id: "leads",
          label: "Leads",
          route: "/leads",
          icon: "users",
          group: "sales",
          requiredRoles: ["sales", "admin"],
          requiredPermissions: ["crm:read"],
          sortOrder: 1 },
      ] },
  ] };

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <NavRegistryProvider>{children}</NavRegistryProvider>
    </QueryClientProvider>
  );
  Wrapper.displayName = "TestWrapper";
  return Wrapper;
}

describe("NavRegistryContext", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("fetches registry and exposes groups on success", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: mockRegistry });

    const { result } = renderHook(() => useNavRegistry(), {
      wrapper: createWrapper() });

    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.groups).toHaveLength(1);
    expect(result.current.groups[0].groupId).toBe("sales");
    expect(result.current.error).toBe(false);
    expect(result.current.fromCache).toBe(false);
  });

  it("writes successful fetch result to localStorage cache", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: mockRegistry });

    const { result } = renderHook(() => useNavRegistry(), {
      wrapper: createWrapper() });

    await waitFor(() => expect(result.current.loading).toBe(false));

    const cached = localStorage.getItem(SUBDOMAIN_CACHE_KEY);
    expect(cached).not.toBeNull();
    const parsed = JSON.parse(cached!);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].groupId).toBe("sales");
  });

  it("falls back to localStorage cache on fetch failure and sets fromCache: true", async () => {
    // Pre-populate cache
    localStorage.setItem(SUBDOMAIN_CACHE_KEY, JSON.stringify(mockRegistry));

    vi.mocked(api.get).mockRejectedValue(new Error("Network error"));

    const { result } = renderHook(() => useNavRegistry(), {
      wrapper: createWrapper() });

    await waitFor(() => expect(result.current.error).toBe(true), { timeout: 5000 });

    expect(result.current.fromCache).toBe(true);
    expect(result.current.groups).toHaveLength(1);
    expect(result.current.groups[0].groupId).toBe("sales");
  });

  it("returns empty groups and error: true when fetch fails and no cache exists", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Network error"));

    const { result } = renderHook(() => useNavRegistry(), {
      wrapper: createWrapper() });

    await waitFor(() => expect(result.current.error).toBe(true), { timeout: 5000 });

    expect(result.current.fromCache).toBe(false);
    expect(result.current.groups).toHaveLength(0);
  });

  it("exposes a refetch function", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: mockRegistry });

    const { result } = renderHook(() => useNavRegistry(), {
      wrapper: createWrapper() });

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(typeof result.current.refetch).toBe("function");
  });
});
