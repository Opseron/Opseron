import type { DynamicObjectService } from "@Opseron/shared/dynamic-objects/DynamicObjectService.js";

export interface ObjectTab {
  id: string;
  label: string;
  route: string;
  icon?: string;
  isRelationship?: boolean;
}

export interface ObjectRelationship {
  type: string;
  label: string;
  targetType: string;
  cardinality: "one" | "many";
  route: string;
}

export interface ObjectAction {
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  icon?: string;
  requiredPermission?: string;
}

export interface ObjectTypeDefinition {
  type: string;
  label: string;
  pluralLabel: string;
  icon: string;
  moduleId: string;
  routes: {
    list: string;
    detail: string;
  };
  tabs: ObjectTab[];
  relationships?: ObjectRelationship[];
  sidebarSections?: { id: string; label: string }[];
  defaultActions?: ObjectAction[];
}

export interface ObjectTypeBridgePayload {
  moduleId: string;
  definition: ObjectTypeDefinition;
}

function toTitleCase(str: string): string {
  return str
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function buildObjectTypeDefinition(schema: Record<string, unknown>): ObjectTypeDefinition {
  const objectName = schema.objectName as string;
  const pluralLabel = (schema.pluralLabel as string) ?? toTitleCase(objectName) + "s";
  const fields = ((schema.fieldsSchema as Record<string, unknown>)?.fields ?? []) as Array<{
    fieldName: string;
    label: string;
  }>;

  const tabs: ObjectTab[] = [
    { id: "details", label: "Details", route: `/${objectName}/${objectName}/:id` },
    { id: "related", label: "Related", route: `/${objectName}/${objectName}/:id/related`, isRelationship: true },
  ];

  const relationships: ObjectRelationship[] | undefined = (schema.relationships as Array<{
    type?: string;
    label?: string;
    targetType?: string;
    cardinality?: "one" | "many";
  }>)?.map((rel) => ({
    type: rel.type ?? "related_to",
    label: rel.label ?? toTitleCase(rel.type ?? "related"),
    targetType: rel.targetType ?? "unknown",
    cardinality: rel.cardinality ?? "many",
    route: `/${objectName}/${objectName}/:id/related`,
  }));

  const sidebarSections = fields.slice(0, 10).map((f) => ({
    id: f.fieldName,
    label: f.label ?? toTitleCase(f.fieldName),
  }));

  const defaultActions: ObjectAction[] = [
    { id: "edit", label: "Edit", variant: "primary", icon: "edit" },
    { id: "delete", label: "Delete", variant: "danger", icon: "trash" },
  ];

  return {
    type: objectName,
    label: toTitleCase(objectName),
    pluralLabel,
    icon: "cube",
    moduleId: `custom_objects.${objectName}`,
    routes: {
      list: `/config/custom-objects/${objectName}`,
      detail: `/config/custom-objects/${objectName}/:id`,
    },
    tabs,
    relationships,
    sidebarSections,
    defaultActions,
  };
}

export async function generateRegistrationManifest(
  tenantId: string,
  service: DynamicObjectService,
): Promise<ObjectTypeBridgePayload[]> {
  const schemas = await service.getSchemas(tenantId);
  return schemas.map((schema) => {
    const definition = buildObjectTypeDefinition(schema as Record<string, unknown>);
    return {
      moduleId: definition.moduleId,
      definition,
    };
  });
}

export { buildObjectTypeDefinition };
