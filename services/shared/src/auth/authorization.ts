/**
 * Centralized Authorization Engine
 *
 * Single source of truth for access control across all services.
 * Replaces scattered permission checks with unified canAccess() function.
 *
 * Usage:
 *   import { canAccess, AccessContext } from "@Opseron/shared/auth/authorization.js";
 *
 *   const ctx: AccessContext = {
 *     userId: req.user.id,
 *     userRole: req.user.role,
 *     tenantId: req.headers['x-tenant-id'],
 *     module: 'leads',
 *     permission: 'read',
 *   };
 *
 *   if (!canAccess(ctx)) {
 *     return res.status(403).json({ error: 'Access denied' });
 *   }
 */

export type Role = 'admin' | 'manager' | 'sales' | 'crm' | 'finance' | 'hr' |
  'marketing' | 'support' | 'developer' | 'billing' | 'operations' | 'readonly' |
  'presales' | 'procurement' | 'inventory' | 'manufacturing' | 'viewer';

export type PermissionAction = 'read' | 'write' | 'delete' | 'admin';

export interface AccessContext {
  userId: string;
  userRole: Role;
  tenantId: string;
  module: string;
  action: PermissionAction;
  resourceId?: string;
}

// Permission matrix: role -> module -> allowed actions
const PERMISSION_MATRIX: Record<Role, Record<string, PermissionAction[]>> = {
  admin: {
    '*': ['read', 'write', 'delete', 'admin'],
  },
  manager: {
    leads: ['read', 'write', 'delete'],
    crm: ['read', 'write', 'delete'],
    quotations: ['read', 'write', 'delete'],
    presales: ['read', 'write', 'delete'],
    finance: ['read', 'write'],
    hr: ['read', 'write'],
    marketing: ['read', 'write', 'delete'],
    projects: ['read', 'write', 'delete'],
    tickets: ['read', 'write', 'delete'],
    procurement: ['read', 'write'],
    mrp: ['read', 'write'],
    vendors: ['read', 'write'],
    commerce: ['read', 'write'],
    catalog: ['read', 'write'],
    reports: ['read'],
    knowledge: ['read', 'write'],
    service: ['read', 'write'],
    config: ['read'],
    developer: ['read'],
  },
  sales: {
    leads: ['read', 'write'],
    crm: ['read', 'write'],
    quotations: ['read', 'write'],
    projects: ['read'],
    tickets: ['read'],
    marketing: ['read'],
    reports: ['read'],
  },
  crm: {
    leads: ['read', 'write'],
    crm: ['read', 'write'],
    projects: ['read'],
    tickets: ['read'],
    reports: ['read'],
  },
  finance: {
    finance: ['read', 'write', 'delete'],
    commerce: ['read', 'write'],
    projects: ['read'],
    reports: ['read'],
  },
  hr: {
    hr: ['read', 'write', 'delete'],
    projects: ['read'],
    reports: ['read'],
  },
  marketing: {
    marketing: ['read', 'write', 'delete'],
    leads: ['read'],
    crm: ['read'],
    reports: ['read'],
  },
  support: {
    tickets: ['read', 'write', 'delete'],
    knowledge: ['read', 'write'],
    projects: ['read'],
    crm: ['read'],
  },
  developer: {
    developer: ['read', 'write', 'delete'],
    config: ['read', 'write'],
    integration: ['read', 'write'],
  },
  billing: {
    finance: ['read', 'write'],
    commerce: ['read', 'write'],
  },
  operations: {
    projects: ['read', 'write', 'delete'],
    tickets: ['read', 'write'],
    mrp: ['read', 'write'],
    procurement: ['read', 'write'],
    vendors: ['read', 'write'],
  },
  readonly: {
    leads: ['read'],
    crm: ['read'],
    finance: ['read'],
    hr: ['read'],
    marketing: ['read'],
    projects: ['read'],
    tickets: ['read'],
    procurement: ['read'],
    mrp: ['read'],
    vendors: ['read'],
    commerce: ['read'],
    catalog: ['read'],
    reports: ['read'],
    knowledge: ['read'],
    service: ['read'],
  },
  presales: {
    presales: ['read', 'write', 'delete'],
    leads: ['read'],
    quotations: ['read', 'write'],
    projects: ['read'],
  },
  procurement: {
    procurement: ['read', 'write', 'delete'],
    vendors: ['read', 'write'],
    mrp: ['read'],
    projects: ['read'],
  },
  inventory: {
    mrp: ['read', 'write'],
    procurement: ['read'],
    vendors: ['read'],
  },
  manufacturing: {
    mrp: ['read', 'write', 'delete'],
    projects: ['read'],
    procurement: ['read'],
  },
  viewer: {
    leads: ['read'],
    crm: ['read'],
    projects: ['read'],
    tickets: ['read'],
  },
};

// Module to tier mapping
const MODULE_TIER: Record<string, 'free' | 'starter' | 'business' | 'enterprise'> = {
  leads: 'free',
  crm: 'free',
  quotations: 'free',
  presales: 'free',
  finance: 'business',
  hr: 'business',
  marketing: 'free',
  projects: 'free',
  tickets: 'free',
  procurement: 'enterprise',
  mrp: 'enterprise',
  vendors: 'free',
  commerce: 'enterprise',
  catalog: 'enterprise',
  reports: 'free',
  knowledge: 'free',
  service: 'free',
  config: 'enterprise',
  developer: 'enterprise',
  compliance: 'enterprise',
  collab: 'free',
  integration: 'enterprise',
  workflow: 'business',
  copilot: 'enterprise',
  file: 'free',
};

export function canAccess(ctx: AccessContext): boolean {
  const { userRole, module, action } = ctx;

  // Admin has full access
  if (userRole === 'admin') {
    return true;
  }

  // Get role permissions for this module
  const rolePermissions = PERMISSION_MATRIX[userRole];

  if (!rolePermissions) {
    return false;
  }

  // Check wildcard permissions first
  if (rolePermissions['*']) {
    return rolePermissions['*'].includes(action);
  }

  // Check module-specific permissions
  const modulePermissions = rolePermissions[module];

  if (!modulePermissions) {
    return false;
  }

  return modulePermissions.includes(action);
}

export function getAccessibleModules(userRole: Role): string[] {
  const rolePermissions = PERMISSION_MATRIX[userRole];
  if (!rolePermissions) return [];

  const modules = new Set<string>();

  if (rolePermissions['*']) {
    // Has wildcard - can access all modules
    return Object.keys(MODULE_TIER);
  }

  for (const module of Object.keys(rolePermissions)) {
    if (rolePermissions[module] && rolePermissions[module].length > 0) {
      modules.add(module);
    }
  }

  return Array.from(modules);
}

export function getModuleRequiredTier(module: string): 'free' | 'starter' | 'business' | 'enterprise' {
  return MODULE_TIER[module] || 'business';
}

export function checkModuleAccess(userRole: Role, module: string): boolean {
  const rolePermissions = PERMISSION_MATRIX[userRole];

  if (!rolePermissions) return false;
  if (rolePermissions['*']) return true;

  return !!rolePermissions[module] && rolePermissions[module].length > 0;
}

export function getRolePermissions(userRole: Role, module: string): PermissionAction[] {
  const rolePermissions = PERMISSION_MATRIX[userRole];

  if (!rolePermissions) return [];

  if (rolePermissions['*']) {
    return ['read', 'write', 'delete', 'admin'];
  }

  return rolePermissions[module] || [];
}

export function hasPermission(userRole: Role, module: string, action: PermissionAction): boolean {
  const permissions = getRolePermissions(userRole, module);
  return permissions.includes(action);
}

export function isAdmin(role: Role): boolean {
  return role === 'admin';
}

export function canManageUsers(role: Role): boolean {
  return role === 'admin' || role === 'manager';
}

export function canManageBilling(role: Role): boolean {
  return role === 'admin' || role === 'billing' || role === 'finance';
}

export function canAccessSettings(role: Role): boolean {
  return role === 'admin' || role === 'developer' || role === 'manager';
}