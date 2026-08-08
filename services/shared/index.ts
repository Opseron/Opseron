/**
 * @Opseron/shared — barrel export
 * Import individual sub-paths (e.g. "@Opseron/shared/errorResponse.js") for
 * tree-shaking, or import from this barrel for convenience in tests / scripts.
 */

export * from "./createService.js";
export * from "./optimisticLock.js";
export * from "./errorResponse.js";
export * from "./featureFlags.js";
export * from "./src/audit/auditTypes.js";
export * from "./src/audit/auditProducer.js";
export * from "./src/audit/constants.js";
export * from "./src/errors/AppError.js";
export * from "./src/errors/errorCatalog.js";
export * from "./src/dynamic-objects/DynamicObjectService.js";
export * from "./src/middleware/fieldSecurity.js";
export * from "./src/middleware/requirePermission.js";
export * from "./src/utils/ssrfGuard.js";
export * from "./src/utils/departmentScope.js";
export * from "./src/utils/resourceAccess.js";
