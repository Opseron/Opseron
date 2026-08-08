import React, { createContext, useContext, useState, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useModuleNav } from "./ModuleNavContext";
import { useSubdomain } from "./SubdomainContext";
import { useBranch } from "./BranchContext";

export interface WorkspaceState {
  activeModuleId: string | null;
  subdomain: string | null;
  branchId: string | null;
  currentRoute: string;
  previousModuleId: string | null;
  workspaceEnteredAt: number;
  isWorkspacePage: boolean;
  isMainApp: boolean;
  moduleNavItems: { label: string; route: string; requiredPermission?: string }[];
}

const WorkspaceContext = createContext<WorkspaceState>({
  activeModuleId: null,
  subdomain: null,
  branchId: null,
  currentRoute: "/",
  previousModuleId: null,
  workspaceEnteredAt: 0,
  isWorkspacePage: false,
  isMainApp: true,
  moduleNavItems: [],
});

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const moduleNav = useModuleNav();
  const { subdomain } = useSubdomain();
  const { activeBranchId } = useBranch();

  const [workspaceEnteredAt] = useState(() => Date.now());

  const currentModule = moduleNav?.current ?? null;
  const activeModuleId = currentModule?.moduleId ?? null;

  // Track the previous module id (React-sanctioned pattern: store info from previous renders)
  const [previousModuleId, setPreviousModuleId] = useState<string | null>(null);
  if (activeModuleId && previousModuleId !== activeModuleId) {
    setPreviousModuleId(activeModuleId);
  }

  const state = useMemo<WorkspaceState>(() => {
    const moduleNavItems = currentModule?.items ?? [];
    const isWorkspacePage = activeModuleId !== null;
    const isMainApp = !subdomain || subdomain === "app";

    return {
      activeModuleId,
      subdomain,
      branchId: activeBranchId,
      currentRoute: location.pathname,
      previousModuleId,
      workspaceEnteredAt,
      isWorkspacePage,
      isMainApp,
      moduleNavItems,
    };
  }, [activeModuleId, subdomain, activeBranchId, location.pathname, previousModuleId, workspaceEnteredAt, currentModule]);

  return (
    <WorkspaceContext.Provider value={state}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceState {
  return useContext(WorkspaceContext);
}
