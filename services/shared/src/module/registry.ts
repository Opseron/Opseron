/**
 * Module Registry
 *
 * Central registry of all 24 module definitions.
 * Validates that all modules follow the ModuleDefinition contract.
 */

import type { ModuleDefinition } from './moduleDefinition.js';
import { validateModuleDefinition } from './moduleDefinition.js';

interface RegistryEntry {
  module: ModuleDefinition;
  valid: boolean;
  errors: string[];
}

const modules = new Map<string, RegistryEntry>();

export function registerModule(module: ModuleDefinition): void {
  const errors = validateModuleDefinition(module);

  modules.set(module.id, {
    module,
    valid: errors.length === 0,
    errors,
  });

  if (errors.length > 0) {
    console.warn(`Module ${module.id} has validation warnings:`, errors);
  }
}

export function getModule(id: string): ModuleDefinition | undefined {
  return modules.get(id)?.module;
}

export function getAllModules(): ModuleDefinition[] {
  return Array.from(modules.values()).map(e => e.module);
}

export function getModulesByCategory(category: string): ModuleDefinition[] {
  return getAllModules().filter(m => m.category === category);
}

export function getModulesByTier(tier: string): ModuleDefinition[] {
  return getAllModules().filter(m => m.tier === tier);
}

export function validateAllModules(): { valid: boolean; results: RegistryEntry[] } {
  const results = Array.from(modules.values());
  const allValid = results.every(r => r.valid);

  return { valid: allValid, results };
}

export function getModulePermissions(): Record<string, string[]> {
  const permissions: Record<string, string[]> = {};

  for (const [id, entry] of modules) {
    permissions[id] = entry.module.permissions.map(p => p.name);
  }

  return permissions;
}

export function getModuleRoutes(): Record<string, string[]> {
  const routes: Record<string, string[]> = {};

  for (const [id, entry] of modules) {
    routes[id] = entry.module.routes.map(r => `${r.method} ${r.path}`);
  }

  return routes;
}

export function getModuleDependencies(): Record<string, string[]> {
  const deps: Record<string, string[]> = {};

  for (const [id, entry] of modules) {
    deps[id] = entry.module.dependencies?.map(d => d.service) || [];
  }

  return deps;
}

/**
 * Check if a service has all its required modules
 */
export function checkModuleDependencies(serviceName: string): { satisfied: boolean; missing: string[] } {
  const serviceModules = getAllModules().filter(m => m.service === serviceName);
  const requiredDeps = new Set<string>();

  for (const mod of serviceModules) {
    mod.dependencies?.forEach(d => {
      if (!d.optional) requiredDeps.add(d.service);
    });
  }

  const availableModules = new Set(serviceModules.map(m => m.id));
  const missing: string[] = [];

  for (const dep of requiredDeps) {
    if (!availableModules.has(dep)) {
      missing.push(dep);
    }
  }

  return { satisfied: missing.length === 0, missing };
}

/**
 * Initialize and validate all registered modules
 * Call this at service startup to ensure all modules are properly configured
 * 
 * Usage:
 *   import { initializeModules } from "@Opseron/shared/module/registry.js";
 *   
 *   const result = initializeModules();
 *   if (!result.valid) {
 *     console.error("Module validation failed:", result.errors);
 *     process.exit(1);
 *   }
 */
export function initializeModules(): { valid: boolean; moduleCount: number; errors: string[] } {
  const validation = validateAllModules();
  const allModules = getAllModules();
  
  const errors: string[] = [];
  
  for (const entry of validation.results) {
    if (!entry.valid) {
      errors.push(`Module ${entry.module.id}: ${entry.errors.join(", ")}`);
    }
  }
  
  if (errors.length > 0) {
    console.error("Module validation failed:");
    errors.forEach(e => console.error(`  - ${e}`));
  } else {
    console.log(`Module registry initialized: ${allModules.length} modules validated`);
  }
  
  return {
    valid: errors.length === 0,
    moduleCount: allModules.length,
    errors,
  };
}