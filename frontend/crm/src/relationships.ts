import { emitRelationshipTypeRegistration } from "@shared/lib/relationshipBridge";

export function registerCrmRelationships(): void {
  emitRelationshipTypeRegistration({
    moduleId: "crm",
    types: [
      { type: "crm:account:contact", label: "Account Contacts", sourceType: "crm_account", targetType: "crm_contact", cardinality: "many" },
      { type: "crm:account:opportunity", label: "Deals", sourceType: "crm_account", targetType: "opportunity", cardinality: "many" },
      { type: "crm:account:ticket", label: "Support Tickets", sourceType: "crm_account", targetType: "ticket", cardinality: "many" },
      { type: "crm:account:invoice", label: "Invoices", sourceType: "crm_account", targetType: "invoice", cardinality: "many" },
      { type: "crm:account:project", label: "Projects", sourceType: "crm_account", targetType: "project", cardinality: "many" },
      { type: "crm:account:service_order", label: "Service Orders", sourceType: "crm_account", targetType: "service_order", cardinality: "many" },
      { type: "crm:account:quote", label: "Quotations", sourceType: "crm_account", targetType: "quote", cardinality: "many" },
      { type: "crm:contact:opportunity", label: "Contact Deals", sourceType: "crm_contact", targetType: "opportunity", cardinality: "many" },
      { type: "crm:lead:opportunity", label: "Converted To", sourceType: "lead", targetType: "opportunity", cardinality: "one" },
    ],
  });
}
