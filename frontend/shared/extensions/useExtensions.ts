import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listInstalled,
  subscribe,
  getSlotContributions,
  install,
  uninstall,
  setEnabled,
} from "./registry";
import type { ExtensionManifest, ExtensionSlotId, InstalledExtension } from "./types";

const EXTENSIONS_KEY = ["extensions", "installed"];

export function useInstalledExtensions() {
  return useQuery<InstalledExtension[]>({
    queryKey: EXTENSIONS_KEY,
    queryFn: () => listInstalled(),
    staleTime: 30_000,
  });
}

export function useInstalledExtensionsSync() {
  return useSyncExternalStore(subscribe, () => {
    let result: InstalledExtension[] = [];
    listInstalled().then((r) => { result = r; });
    return result;
  }, () => []);
}

export function useSlotContributions(slot: ExtensionSlotId) {
  return useSyncExternalStore(
    subscribe,
    () => getSlotContributions(slot),
    () => getSlotContributions(slot),
  );
}

export function useInstallExtension() {
  const queryClient = useQueryClient();
  return useCallback(async (manifest: ExtensionManifest, config?: Record<string, unknown>) => {
    await install(manifest, config);
    queryClient.invalidateQueries({ queryKey: EXTENSIONS_KEY });
  }, [queryClient]);
}

export function useUninstallExtension() {
  const queryClient = useQueryClient();
  return useCallback(async (id: string) => {
    await uninstall(id);
    queryClient.invalidateQueries({ queryKey: EXTENSIONS_KEY });
  }, [queryClient]);
}

export function useToggleExtension() {
  const queryClient = useQueryClient();
  return useCallback(async (id: string, enabled: boolean) => {
    await setEnabled(id, enabled);
    queryClient.invalidateQueries({ queryKey: EXTENSIONS_KEY });
  }, [queryClient]);
}
