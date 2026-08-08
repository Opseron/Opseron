-- =============================================================================
-- Migration 024: HR payroll status enum extension
--
-- Extends hr_payroll_status with the workflow states introduced by the HRM
-- payroll remediation (Agent 3.3, Wave 1, section 3.3.6): the payroll state
-- machine is draft -> submitted -> approved -> processed -> paid, plus the
-- terminal state voided. lib/db/src/schema/hr.ts payrollStatusEnum now carries
-- the full 6-value union; this migration brings the deployed DB enum in line.
--
-- NOTE: PG enum values added via ALTER TYPE cannot be dropped in the DOWN
-- section (existing rows may reference them); DOWN is a no-op.
--
-- Idempotency: every statement is guarded with IF NOT EXISTS. Same DDL ships
-- in docker/postgres/init.sql under the ---- P3: HRM ERP hardening ---- header.
--
-- Owner:    CTO — HRM remediation (Agent 3.3, Wave 1 integration)
-- Purpose:  Align hr_payroll_status DB enum with the new payroll state machine.
-- Rollback: node scripts/apply-db-migrations.mjs --down 024
-- =============================================================================

---- P3: HRM ERP hardening ----

-- Payroll workflow states (draft -> submitted -> approved -> processed -> paid;
-- voided is terminal). Order follows the lifecycle.
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'submitted';
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'voided';

-- =============================================================================
-- DOWN
-- =============================================================================
-- PG enums cannot drop values; DOWN is intentionally a no-op for safety.
-- (Existing rows using submitted/approved/voided would break otherwise.)
