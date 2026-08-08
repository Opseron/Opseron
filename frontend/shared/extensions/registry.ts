import type {
  ExtensionManifest,
  InstalledExtension,
  ExtensionSlotId,
} from "./types";
import { authFetch } from "@shared/lib/authFetch";

const STORAGE_KEY = "opseron.extensions.v1";
const LISTENERS = new Set<() => void>();
const COMPONENT_REGISTRY = new Map<string, React.ComponentType<unknown>>();

let cachedSerialized: string | null = null;
let cached: InstalledExtension[] = [];

export function registerExtensionComponent(
  id: string,
  component: React.ComponentType<unknown>,
): void {
  COMPONENT_REGISTRY.set(id, component);
}

export function getExtensionComponent(id: string): React.ComponentType<unknown> | undefined {
  return COMPONENT_REGISTRY.get(id);
}

function readLocal(): InstalledExtension[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedSerialized) return cached;
    cachedSerialized = raw;
    cached = raw ? (JSON.parse(raw) as InstalledExtension[]) : [];
    return cached;
  } catch {
    return [];
  }
}

function writeLocal(items: InstalledExtension[]): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(items);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  cachedSerialized = serialized;
  cached = items;
  LISTENERS.forEach((fn) => fn());
  window.dispatchEvent(new CustomEvent("op:extensions:changed"));
}

async function fetchInstalled(): Promise<InstalledExtension[]> {
  try {
    const res = await authFetch("/api/developer/extensions", {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(mapBackendItem);
  } catch {
    return [];
  }
}

async function postInstall(manifest: ExtensionManifest, config?: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await authFetch("/api/developer/extensions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        extensionId: manifest.id,
        name: manifest.name,
        version: manifest.version,
        publisher: manifest.publisher,
        source: manifest.source,
        category: manifest.category,
        description: manifest.description,
        icon: manifest.icon,
        iconColor: manifest.iconColor,
        homepage: manifest.homepage,
        docsUrl: manifest.docsUrl,
        rating: String(manifest.rating ?? ""),
        installs: manifest.installs,
        manifest,
        config,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function deleteUninstall(id: string): Promise<boolean> {
  try {
    const installed = readLocal();
    const ext = installed.find((e) => e.manifest.id === id);
    if (ext?.backendId) {
      const res = await authFetch(`/api/developer/extensions/${ext.backendId}`, { method: "DELETE" });
      return res.ok;
    }
    return false;
  } catch {
    return false;
  }
}

async function patchEnabled(id: string, enabled: boolean): Promise<boolean> {
  try {
    const installed = readLocal();
    const ext = installed.find((e) => e.manifest.id === id);
    if (ext?.backendId) {
      const res = await authFetch(`/api/developer/extensions/${ext.backendId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      return res.ok;
    }
    return false;
  } catch {
    return false;
  }
}

function mapBackendItem(item: Record<string, unknown>): InstalledExtension {
  return {
    manifest: (item.manifest as ExtensionManifest) ?? {
      id: item.extensionId as string,
      name: item.name as string,
      version: item.version as string,
      publisher: item.publisher as string,
      source: (item.source as "marketplace") ?? "marketplace",
      category: item.category as ExtensionManifest["category"],
      description: (item.description as string) ?? "",
    },
    installedAt: item.installedAt as string,
    enabled: (item.enabled as boolean) ?? true,
    config: (item.config as Record<string, unknown>) ?? {},
    backendId: item.id as string,
  };
}

export async function listInstalled(): Promise<InstalledExtension[]> {
  const local = readLocal();
  if (local.length > 0) return local;
  const remote = await fetchInstalled();
  if (remote.length > 0) {
    writeLocal(remote);
    return remote;
  }
  return local;
}

export function isInstalled(id: string): boolean {
  return readLocal().some((e) => e.manifest.id === id);
}

export async function install(manifest: ExtensionManifest, config?: Record<string, unknown>): Promise<InstalledExtension> {
  const items = readLocal();
  if (items.some((e) => e.manifest.id === manifest.id)) {
    const existing = items.find((e) => e.manifest.id === manifest.id)!;
    return existing;
  }

  const backendSuccess = await postInstall(manifest, config);
  const extension: InstalledExtension = {
    manifest,
    installedAt: new Date().toISOString(),
    enabled: true,
    config,
    backendId: undefined,
  };

  if (backendSuccess) {
    const remote = await fetchInstalled();
    if (remote.length > 0) {
      writeLocal(remote);
      return remote.find((e) => e.manifest.id === manifest.id) ?? extension;
    }
  }

  writeLocal([...items, extension]);
  return extension;
}

export async function uninstall(id: string): Promise<void> {
  await deleteUninstall(id);
  writeLocal(readLocal().filter((e) => e.manifest.id !== id));
}

export async function setEnabled(id: string, enabled: boolean): Promise<void> {
  await patchEnabled(id, enabled);
  writeLocal(readLocal().map((e) => (e.manifest.id === id ? { ...e, enabled } : e)));
}

export function updateConfig(id: string, config: Record<string, unknown>): void {
  writeLocal(readLocal().map((e) => (e.manifest.id === id ? { ...e, config } : e)));
}

export async function upsertCustom(manifest: ExtensionManifest): Promise<void> {
  const items = readLocal();
  const next: InstalledExtension = {
    manifest: { ...manifest, source: "custom", updatedAt: new Date().toISOString() },
    installedAt: new Date().toISOString(),
    enabled: true,
    backendId: undefined,
  };
  const idx = items.findIndex((e) => e.manifest.id === manifest.id);

  const backendSuccess = await postInstall(manifest);
  if (backendSuccess) {
    const remote = await fetchInstalled();
    if (remote.length > 0) {
      writeLocal(remote);
      return;
    }
  }

  if (idx >= 0) items[idx] = { ...items[idx], ...next };
  else items.push(next);
  writeLocal(items);
}

export function getSlotContributions(slot: ExtensionSlotId) {
  return readLocal()
    .filter((e) => e.enabled)
    .flatMap((e) =>
      (e.manifest.contributes?.slots ?? [])
        .filter((s) => s.slot === slot)
        .map((s) => ({ extension: e, slot: s })),
    )
    .sort((a, b) => (a.slot.order ?? 0) - (b.slot.order ?? 0));
}

export function subscribe(fn: () => void): () => void {
  LISTENERS.add(fn);
  return () => LISTENERS.delete(fn);
}
