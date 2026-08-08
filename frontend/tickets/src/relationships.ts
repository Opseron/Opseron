import { emitRelationshipTypeRegistration } from "@shared/lib/relationshipBridge";

export function registerTicketsRelationships(): void {
  emitRelationshipTypeRegistration({
    moduleId: "tickets",
    types: [
      { type: "tickets:ticket:account", label: "Related Account", sourceType: "ticket", targetType: "crm_account", cardinality: "one" },
      { type: "tickets:ticket:contact", label: "Related Contact", sourceType: "ticket", targetType: "crm_contact", cardinality: "one" },
      { type: "tickets:ticket:project", label: "Related Project", sourceType: "ticket", targetType: "project", cardinality: "one" },
      { type: "tickets:ticket:article", label: "Suggested Articles", sourceType: "ticket", targetType: "knowledge_article", cardinality: "many" },
    ],
  });
}
