import { sql } from "drizzle-orm";

export {
  dsarStatusEnum,
  erasureStatusEnum,
  riskStatusEnum,
  riskCategoryEnum,
  complianceDsarRequestsTable,
  complianceErasureRequestsTable,
  complianceConsentRecordsTable,
  complianceRiskAssessmentsTable,
  complianceChecklistsTable,
  complianceChecklistItemsTable,
  complianceAuditLogTable,
  complianceServiceRegistryTable,
  complianceDsarServiceResponsesTable,
  complianceErasureServiceResponsesTable,
} from "@workspace/db/schema";

// Append-only trigger SQL for compliance_audit_log
// Applied via db:push using Drizzle's sql template tag
export const complianceAuditLogTriggerSQL = sql`
  CREATE OR REPLACE FUNCTION compliance_audit_log_immutable()
  RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'compliance_audit_log is append-only: % operations are not permitted', TG_OP;
  END;
  $$;

  DROP TRIGGER IF EXISTS trg_compliance_audit_log_immutable ON compliance_audit_log;

  CREATE TRIGGER trg_compliance_audit_log_immutable
    BEFORE UPDATE OR DELETE ON compliance_audit_log
    FOR EACH ROW EXECUTE FUNCTION compliance_audit_log_immutable();
`;
