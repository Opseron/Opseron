/**
 * ModuleDefinition Contract
 *
 * All 24 modules must implement this contract to ensure:
 * - Consistent module structure
 * - Proper RBAC integration
 * - Tenant isolation
 * - Health monitoring
 *
 * Usage:
 *   import { ModuleDefinition } from "@Opseron/shared/module/moduleDefinition.js";
 *
 *   export const myModule: ModuleDefinition = {
 *     id: "leads",
 *     name: "Leads",
 *     service: "lead-service",
 *     permissions: ["leads:read", "leads:write", "leads:delete"],
 *     roles: ["admin", "sales", "crm"],
 *     routes: ["/leads", "/leads/list", "/leads/pipeline"],
 *     navItems: ["leads-dashboard", "leads-list"],
 *     widgets: ["LeadsBySource", "LeadConversionRate"],
 *    AiSkills: ["lead_scoring"],
 *     workflows: ["lead_score_threshold"],
 *   };
 */

export interface ModulePermission {
  name: string;
  description: string;
  category: 'read' | 'write' | 'delete' | 'admin';
}

export interface ModuleRoute {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  permission?: string;
  description?: string;
}

export interface ModuleAiSkill {
  skillId: string;
  name: string;
  description: string;
  triggers?: string[];
}

export interface ModuleWorkflow {
  triggerId: string;
  name: string;
  description: string;
}

export interface ModuleWidget {
  widgetId: string;
  name: string;
  description: string;
}

export interface ModuleDependency {
  service: string;
  optional?: boolean;
}

export interface ModuleDefinition {
  /** Unique module identifier (must match directory name) */
  id: string;

  /** Display name */
  name: string;

  /** Backend service that handles this module */
  service: string;

  /** Service port for health checks */
  port: number;

  /** Module category */
  category: 'sales' | 'operations' | 'finance' | 'supply_chain' | 'people' | 'growth' | 'platform';

  /** Required permissions for this module */
  permissions: ModulePermission[];

  /** Roles that can access this module */
  roles: string[];

  /** API routes provided by this module */
  routes: ModuleRoute[];

  /** Navigation items from NAV_REGISTRY */
  navItems: string[];

  /** Dashboard widgets provided by this module */
  widgets: ModuleWidget[];

  /** AI skills available for this module */
  aiSkills?: ModuleAiSkill[];

  /** Workflow triggers this module publishes */
  workflowTriggers?: ModuleWorkflow[];

  /** Required services for this module to function */
  dependencies?: ModuleDependency[];

  /** Is this module enabled for free tier? */
  tier: 'free' | 'starter' | 'business' | 'enterprise';

  /** Module-specific settings */
  settings?: Record<string, unknown>;
}

/**
 * Validation function to ensure module follows the contract
 */
export function validateModuleDefinition(module: ModuleDefinition): string[] {
  const errors: string[] = [];

  if (!module.id) errors.push('Module id is required');
  if (!module.name) errors.push('Module name is required');
  if (!module.service) errors.push('Module service is required');
  if (!module.port) errors.push('Module port is required');
  if (!module.category) errors.push('Module category is required');
  if (!module.permissions || module.permissions.length === 0) {
    errors.push('Module must define at least one permission');
  }
  if (!module.roles || module.roles.length === 0) {
    errors.push('Module must define at least one role');
  }
  if (!module.routes || module.routes.length === 0) {
    errors.push('Module must define at least one route');
  }

  return errors;
}

/**
 * Get required tier for a module
 */
export function getModuleTier(module: ModuleDefinition): 'free' | 'starter' | 'business' | 'enterprise' {
  return module.tier || 'free';
}

/**
 * Check if user has access to module based on role
 */
export function canAccessModule(module: ModuleDefinition, userRole: string): boolean {
  return module.roles.includes(userRole) || userRole === 'admin';
}

/**
 * Check if module has a specific permission
 */
export function hasPermission(module: ModuleDefinition, permission: string): boolean {
  return module.permissions.some(p => p.name === permission);
}

/**
 * Get all permissions for a module
 */
export function getModulePermissions(module: ModuleDefinition): string[] {
  return module.permissions.map(p => p.name);
}

/**
 * Get all workflow triggers for a module
 */
export function getModuleTriggers(module: ModuleDefinition): string[] {
  return module.workflowTriggers?.map(t => t.triggerId) || [];
}

/**
 * Get all AI skills for a module
 */
export function getModuleAiSkills(module: ModuleDefinition): string[] {
  return module.aiSkills?.map(s => s.skillId) || [];
}