import { emitRelationshipTypeRegistration } from "@shared/lib/relationshipBridge";

export function registerLeadsRelationships(): void {
  emitRelationshipTypeRegistration({
    moduleId: "leads",
    types: [
      { type: "leads:lead:activity", label: "Lead Activities", sourceType: "lead", targetType: "activity", cardinality: "many" },
      { type: "leads:lead:file", label: "Lead Files", sourceType: "lead", targetType: "file", cardinality: "many" },
      { type: "leads:lead:deal", label: "Linked Deals", sourceType: "lead", targetType: "deal", cardinality: "one" },
      { type: "leads:lead:account", label: "Linked Account", sourceType: "lead", targetType: "crm_account", cardinality: "one" },
      { type: "leads:lead:contact", label: "Linked Contact", sourceType: "lead", targetType: "crm_contact", cardinality: "one" },
      { type: "leads:lead:ticket", label: "Linked Tickets", sourceType: "lead", targetType: "ticket", cardinality: "many" },
      { type: "leads:lead:task", label: "Linked Tasks", sourceType: "lead", targetType: "task", cardinality: "many" },
      { type: "leads:opportunity:contact", label: "Opportunity Contacts", sourceType: "opportunity", targetType: "crm_contact", cardinality: "many" },
      { type: "leads:opportunity:team_member", label: "Team Members", sourceType: "opportunity", targetType: "user", cardinality: "many" },
      { type: "leads:opportunity:quote", label: "Linked Quotes", sourceType: "opportunity", targetType: "quote", cardinality: "many" },
    ],
  });
}
