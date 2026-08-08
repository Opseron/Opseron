/**
 * Authorization Middleware
 *
 * Uses centralized authorization engine to enforce access control.
 * Drop-in replacement for requirePermission with canAccess logic.
 *
 * Usage:
 *   import { requireAuthorization } from "@Opseron/shared/middleware/requireAuthorization.js";
 *
 *   // Simple usage - checks if user role has permission for module
 *   router.get('/leads', requireAuthorization('leads', 'read'), handler);
 *
 *   // Advanced - with custom user role extraction
 *   router.post('/leads',
 *     requireAuthorization('leads', 'write', (req) => req.user.role),
 *     createLead
 *   );
 */

import type { Request, Response, NextFunction } from 'express';
import {
  canAccess,
  getAccessibleModules,
  type AccessContext,
  type Role,
  type PermissionAction,
} from '../auth/authorization.js';

export type RoleExtractor = (req: Request) => Role;

interface AuthorizationOptions {
  module: string;
  action: PermissionAction;
  roleExtractor?: RoleExtractor;
  resourceIdExtractor?: (req: Request) => string | undefined;
}

/**
 * Create authorization middleware with custom configuration
 */
export function createAuthorizationMiddleware(options: AuthorizationOptions) {
  const { module, action, roleExtractor, resourceIdExtractor } = options;

  const defaultRoleExtractor: RoleExtractor = (req: Request): Role => {
    const role = req.headers['x-user-role'] as string | undefined;
    return (role as Role) || 'viewer';
  };

  const getRole = roleExtractor || defaultRoleExtractor;

  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.headers['x-user-id'] as string || 'anonymous';
    const userRole = getRole(req);
    const tenantId = req.headers['x-tenant-id'] as string || '';
    const resourceId = resourceIdExtractor ? resourceIdExtractor(req) : undefined;

    const context: AccessContext = {
      userId,
      userRole,
      tenantId,
      module,
      action,
      resourceId,
    };

    if (!canAccess(context)) {
      console.warn(`Access denied: ${userRole} tried to ${action} ${module}`, {
        userId,
        module,
        action,
        path: req.path,
      });

      res.status(403).json({
        error: 'Access denied',
        code: 'AUTHORIZATION_DENIED',
        message: `You don't have permission to ${action} ${module}`,
        requiredRole: module,
        requiredAction: action,
      });
      return;
    }

    next();
  };
}

/**
 * Shorthand middlewares for common use cases
 */

export function requireAuthorization(
  module: string,
  action: PermissionAction,
  roleExtractor?: RoleExtractor
) {
  return createAuthorizationMiddleware({ module, action, roleExtractor });
}

export const requireRead = (module: string, roleExtractor?: RoleExtractor) =>
  requireAuthorization(module, 'read', roleExtractor);

export const requireWrite = (module: string, roleExtractor?: RoleExtractor) =>
  requireAuthorization(module, 'write', roleExtractor);

export const requireDelete = (module: string, roleExtractor?: RoleExtractor) =>
  requireAuthorization(module, 'delete', roleExtractor);

export const requireAdmin = (module: string, roleExtractor?: RoleExtractor) =>
  requireAuthorization(module, 'admin', roleExtractor);

/**
 * Check if current request has access (for conditional logic)
 */
export function hasAccess(req: Request, module: string, action: PermissionAction): boolean {
  const role = (req.headers['x-user-role'] as Role) || 'viewer';
  const userId = req.headers['x-user-id'] as string || 'anonymous';
  const tenantId = req.headers['x-tenant-id'] as string || '';

  return canAccess({
    userId,
    userRole: role,
    tenantId,
    module,
    action,
  });
}

/**
 * Get user's accessible modules
 */
export function getUserModules(req: Request): string[] {
  const role = (req.headers['x-user-role'] as Role) || 'viewer';

  return getAccessibleModules(role);
}