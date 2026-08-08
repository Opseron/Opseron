import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api, { setActiveBranchHeader } from "@shared/lib/apiClient";
import { setBranchIdForFetch } from "@shared/lib/authFetch";
import { setBranchIdGetter } from "@workspace/api-client-react";
import { useAuth } from "@shared/contexts/AuthContext";

// Never leak an unvalidated branch id into generated-client requests. The
// getter reads a module-level holder that BranchProvider only fills from the
// server-validated effective branch (see syncSinks). Until branches have
// resolved the holder is null, so bootstrap calls (/me, /me/branches,
// /tenants, ...) go out unscoped and are NOT rejected by the gateway branch
// middleware for an id that no longer exists in the tenant.
let resolvedBranchId: string | null = null;
setBranchIdGetter(() => resolvedBranchId);

export interface TenantBranch {
  id: string;
  name: string;
  slug?: string;
  path?: string;
  level?: number;
  accessLevel?: "member" | "read" | "write";
  source?: "direct" | "cross_branch" | "hierarchy";
  isDefault?: boolean;
}

interface BranchesResponse {
  branches: TenantBranch[];
  homeBranchId: string | null;
  canViewAllBranches: boolean;
}

interface BranchContextValue {
  activeBranchId: string | null;
  activeBranchName: string | null;
  setActiveBranchId: (id: string | null) => void;
  branches: TenantBranch[];
  homeBranchId: string | null;
  canViewAllBranches: boolean;
  branchLoading: boolean;
}

const BranchContext = createContext<BranchContextValue>({
  activeBranchId: null,
  activeBranchName: null,
  setActiveBranchId: () => {},
  branches: [],
  homeBranchId: null,
  canViewAllBranches: false,
  branchLoading: true,
});

/**
 * Resolve the effective active branch:
 * - localStorage value wins IF it is still valid for this user:
 *   - null (or an id in `branches`) when canViewAllBranches is true
 *   - an id still present in `branches` when canViewAllBranches is false
 * - otherwise fall back to the default (null for hierarchy roles, homeBranchId otherwise).
 */
function resolveEffectiveBranchId(
  stored: string | null,
  branches: TenantBranch[],
  canViewAllBranches: boolean,
  homeBranchId: string | null,
): string | null {
  if (canViewAllBranches) {
    if (stored === null) return null;
    return branches.some(b => b.id === stored) ? stored : null;
  }
  if (stored !== null && branches.some(b => b.id === stored)) return stored;
  return homeBranchId ?? branches[0]?.id ?? null;
}

export function BranchProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();

  const [activeBranchId, setActiveBranchIdState] = useState<string | null>(() => {
    return localStorage.getItem("activeBranchId");
  });

  const { data, isLoading } = useQuery<BranchesResponse>({
    queryKey: ["auth", "me", "branches"],
    queryFn: () => api.get("/api/auth/me/branches").then(r => r.data),
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });

  const branches = useMemo(() => data?.branches ?? [], [data]);
  const homeBranchId = data?.homeBranchId ?? null;
  const canViewAllBranches = data?.canViewAllBranches ?? false;

  const syncSinks = useCallback((id: string | null) => {
    // Keep axios and fetch layers in sync with the active branch.
    // Only ever called with a server-validated id (or null): the holder that
    // feeds the generated client is filled here and nowhere else.
    resolvedBranchId = id;
    setActiveBranchHeader(id);
    setBranchIdForFetch(id);
  }, []);

  const setActiveBranchId = useCallback((id: string | null) => {
    setActiveBranchIdState(id);
    if (id) {
      localStorage.setItem("activeBranchId", id);
    } else {
      localStorage.removeItem("activeBranchId");
    }
    syncSinks(id);
    // Invalidate all cached queries so every module refetches with the new branch
    queryClient.invalidateQueries();
  }, [queryClient, syncSinks]);

  // Deliberately no branch header on mount: the persisted value is UNVALIDATED
  // until /api/auth/me/branches resolves. Sending it early would 403 the branch
  // enumeration itself (deadlock when localStorage holds a stale id). Bootstrap
  // requests go out unscoped; the gateway injects the home branch for regular
  // users / leaves override roles in all-branches mode, and the effect below
  // re-syncs the validated id the moment branches resolve.
  const effectiveBranchId = data
    ? resolveEffectiveBranchId(activeBranchId, branches, canViewAllBranches, homeBranchId)
    : activeBranchId;

  // Adjust state during render (React-sanctioned pattern for storing info from previous renders)
  if (data && effectiveBranchId !== activeBranchId) {
    setActiveBranchIdState(effectiveBranchId);
  }

  useEffect(() => {
    if (!data) return;
    syncSinks(effectiveBranchId);
    if (effectiveBranchId !== activeBranchId) {
      if (effectiveBranchId) {
        localStorage.setItem("activeBranchId", effectiveBranchId);
      } else {
        localStorage.removeItem("activeBranchId");
      }
      queryClient.invalidateQueries();
    }
  }, [data, effectiveBranchId, activeBranchId, syncSinks, queryClient]);

  const activeBranchName = useMemo(
    () => branches.find(b => b.id === activeBranchId)?.name ?? null,
    [branches, activeBranchId],
  );

  const value = useMemo<BranchContextValue>(
    () => ({
      activeBranchId,
      activeBranchName,
      setActiveBranchId,
      branches,
      homeBranchId,
      canViewAllBranches,
      branchLoading: isLoading,
    }),
    [activeBranchId, activeBranchName, setActiveBranchId, branches, homeBranchId, canViewAllBranches, isLoading],
  );

  return (
    <BranchContext.Provider value={value}>
      {children}
    </BranchContext.Provider>
  );
}

export function useBranch() {
  return useContext(BranchContext);
}
