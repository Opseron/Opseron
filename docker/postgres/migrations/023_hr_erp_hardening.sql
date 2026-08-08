-- =============================================================================
-- Migration 023: HRM ERP hardening
--
-- Extends the HR schema (lib/db/src/schema/hr.ts, single source of truth) to
-- cover all 12 HRM mission sections. The 9 lifecycle/onboarding/offboarding/
-- goals/1:1/training tables (hr_lifecycle_events, hr_onboarding_checklists,
-- hr_onboarding_tasks, hr_offboarding_checklists, hr_offboarding_tasks,
-- hr_goals, hr_one_on_ones, hr_training_courses, hr_training_enrollments)
-- already exist in init.sql and are NOT re-created here — this migration only
-- adds what init.sql does not yet have (and its DOWN section must not drop
-- those pre-existing tables).
--
--  1. Enum extensions: hr_employment_type += intern, freelance;
--     hr_leave_type += maternity, paternity, custom ('parental' stays in the
--     DB for backward compat but is removed from the TS enum);
--     hr_applicant_stage += technical_assessment, hr_interview,
--     manager_interview, accepted.
--  2. New columns on existing tables (hr_employees soft-delete + master data,
--     hr_job_postings / hr_applicants recruitment, hr_leave_requests /
--     hr_attendance / hr_performance_reviews / hr_benefits /
--     hr_employee_benefits / hr_payroll_runs / hr_payslips /
--     hr_departments).
--  3. New tables for recruitment (3.3.1), employee master (3.3.2), org
--     structure (3.3.3), attendance & time (3.3.4), leave (3.3.5), payroll
--     (3.3.6), performance (3.3.8), learning (3.3.9), assets (3.3.10).
--  4. hr_employees soft-delete-restore unique index (tenant_id, email) WHERE
--     deleted_at IS NULL.
--
-- Idempotency: every statement is guarded (ALTER TYPE ... ADD VALUE IF NOT
-- EXISTS, ALTER TABLE ... ADD COLUMN IF NOT EXISTS, CREATE TABLE IF NOT
-- EXISTS, CREATE INDEX IF NOT EXISTS, DO $$ ... EXCEPTION for uniques). Same
-- DDL ships in docker/postgres/init.sql under the ---- P3 ---- header.
--
-- Owner:    Schema & Database Engineer — HRM remediation (Agent 3.3, Wave 0)
-- Purpose:  Complete HRM data model for the 12-section mission.
-- Rollback: node scripts/apply-db-migrations.mjs --down 023
-- =============================================================================

---- P3: HRM ERP hardening ----

-- ── 0. Enum extensions (Task D) ─────────────────────────────────────────────
ALTER TYPE hr_employment_type ADD VALUE IF NOT EXISTS 'intern';
ALTER TYPE hr_employment_type ADD VALUE IF NOT EXISTS 'freelance';

ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'maternity';
ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'paternity';
ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'custom';

ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'technical_assessment';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'hr_interview';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'manager_interview';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'accepted';

-- ── 1. Existing-table extensions (Task C) ───────────────────────────────────

-- 1.1 hr_employees: master data + soft delete
ALTER TABLE hr_employees
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS marital_status TEXT,
  ADD COLUMN IF NOT EXISTS national_id TEXT,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry DATE,
  ADD COLUMN IF NOT EXISTS tax_identifier TEXT,
  ADD COLUMN IF NOT EXISTS profile_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS address JSONB,
  ADD COLUMN IF NOT EXISTS salary_grade TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- 1.2 hr_departments
ALTER TABLE hr_departments
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS effective_from DATE,
  ADD COLUMN IF NOT EXISTS effective_to DATE,
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

-- 1.3 hr_job_postings: compensation + approval fields
ALTER TABLE hr_job_postings
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES hr_departments(id),
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS hiring_manager_id UUID,
  ADD COLUMN IF NOT EXISTS min_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS max_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS salary_currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS required_skills JSONB,
  ADD COLUMN IF NOT EXISTS required_certifications JSONB,
  ADD COLUMN IF NOT EXISTS template_id UUID,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- 1.4 hr_applicants: candidate profile
ALTER TABLE hr_applicants
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS current_company TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS skills JSONB,
  ADD COLUMN IF NOT EXISTS experience JSONB,
  ADD COLUMN IF NOT EXISTS education JSONB,
  ADD COLUMN IF NOT EXISTS certifications JSONB,
  ADD COLUMN IF NOT EXISTS portfolio_url TEXT,
  ADD COLUMN IF NOT EXISTS social_profiles JSONB,
  ADD COLUMN IF NOT EXISTS ai_parsed JSONB,
  ADD COLUMN IF NOT EXISTS duplicate_of_id UUID,
  ADD COLUMN IF NOT EXISTS expected_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS available_from DATE;

-- 1.5 hr_leave_requests: multi-level approval
ALTER TABLE hr_leave_requests
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS approval_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS required_approval_level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS workflow_status TEXT;

-- 1.6 hr_attendance: status + geo + shift
ALTER TABLE hr_attendance
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'present',
  ADD COLUMN IF NOT EXISTS break_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overtime_hours NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS work_type TEXT NOT NULL DEFAULT 'onsite',
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS shift_id UUID,
  ADD COLUMN IF NOT EXISTS correction_of_id UUID,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 1.7 hr_performance_reviews
ALTER TABLE hr_performance_reviews
  ADD COLUMN IF NOT EXISTS template_id UUID,
  ADD COLUMN IF NOT EXISTS comments TEXT,
  ADD COLUMN IF NOT EXISTS promotion_recommendation TEXT,
  ADD COLUMN IF NOT EXISTS manager_review TEXT,
  ADD COLUMN IF NOT EXISTS self_review TEXT,
  ADD COLUMN IF NOT EXISTS reviewer_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS period_start DATE,
  ADD COLUMN IF NOT EXISTS period_end DATE;

-- 1.8 hr_benefits
ALTER TABLE hr_benefits
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS eligibility_job_levels JSONB,
  ADD COLUMN IF NOT EXISTS eligibility_rule TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS auto_enroll BOOLEAN NOT NULL DEFAULT FALSE;

-- 1.9 hr_employee_benefits: soft unenroll (status instead of delete)
ALTER TABLE hr_employee_benefits
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS cancelled_by_id UUID,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- 1.10 hr_payroll_runs: approvals, locking, versioning
ALTER TABLE hr_payroll_runs
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS previous_run_id UUID,
  ADD COLUMN IF NOT EXISTS adjustment_run BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 1.11 hr_payslips: earnings breakdown + payment status
ALTER TABLE hr_payslips
  ADD COLUMN IF NOT EXISTS earnings JSONB,
  ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS social_security_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS benefits_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';

-- 1.12 hr_employees: soft-delete-restore unique index
DO $$ BEGIN
  CREATE UNIQUE INDEX hr_employees_tenant_email_active_uniq ON hr_employees(tenant_id, email) WHERE deleted_at IS NULL;
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- ── 2. Recruitment (3.3.1) ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_job_templates (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  title                 TEXT,
  description           TEXT,
  department_id         UUID REFERENCES hr_departments(id),
  employment_type       hr_employment_type NOT NULL DEFAULT 'full_time',
  min_salary            NUMERIC(15,2),
  max_salary            NUMERIC(15,2),
  salary_currency       TEXT NOT NULL DEFAULT 'USD',
  requirements          TEXT,
  required_skills       JSONB,
  required_certifications JSONB,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_job_templates_tenant_idx ON hr_job_templates(tenant_id);

CREATE TABLE IF NOT EXISTS hr_interviews (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  applicant_id     UUID NOT NULL REFERENCES hr_applicants(id) ON DELETE CASCADE,
  job_posting_id   UUID REFERENCES hr_job_postings(id),
  round            INTEGER NOT NULL DEFAULT 1,
  stage_enum       hr_applicant_stage,
  scheduled_at     TIMESTAMPTZ,
  duration_minutes INTEGER,
  location         TEXT,
  meeting_url      TEXT,
  status           TEXT NOT NULL DEFAULT 'scheduled',
  interviewer_ids  UUID[] NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_interviews_tenant_applicant_idx ON hr_interviews(tenant_id, applicant_id);

CREATE TABLE IF NOT EXISTS hr_interview_feedback (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  interview_id  UUID NOT NULL REFERENCES hr_interviews(id) ON DELETE CASCADE,
  interviewer_id UUID,
  rating        INTEGER,
  scores        JSONB,
  feedback      TEXT,
  submitted_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS hr_interview_feedback_tenant_interview_idx ON hr_interview_feedback(tenant_id, interview_id);
DO $$ BEGIN
  ALTER TABLE hr_interview_feedback ADD CONSTRAINT hr_interview_feedback_rating_check CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS hr_offers (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  applicant_id           UUID NOT NULL REFERENCES hr_applicants(id) ON DELETE CASCADE,
  job_posting_id         UUID REFERENCES hr_job_postings(id),
  offer_date             DATE,
  offer_letter_url       TEXT,
  contract_url           TEXT,
  base_salary            NUMERIC(15,2),
  currency               TEXT NOT NULL DEFAULT 'USD',
  status                 TEXT NOT NULL DEFAULT 'draft',
  required_approval_level INTEGER NOT NULL DEFAULT 1,
  approval_level         INTEGER NOT NULL DEFAULT 0,
  approved_by_id         UUID,
  approved_at            TIMESTAMPTZ,
  expires_at             TIMESTAMPTZ,
  signed_at              TIMESTAMPTZ,
  decision               TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_offers_tenant_applicant_idx ON hr_offers(tenant_id, applicant_id);

-- ── 3. Employee master (3.3.2) ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_employee_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  employee_id         UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  document_type       TEXT NOT NULL,
  title               TEXT,
  file_id             UUID,
  expires_at          TIMESTAMPTZ,
  reminder_days_before INTEGER,
  is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_documents_tenant_employee_idx ON hr_employee_documents(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_emergency_contacts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  relationship  TEXT,
  phone         TEXT,
  email         TEXT,
  is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_emergency_contacts_tenant_employee_idx ON hr_emergency_contacts(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_employee_professional (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  category      TEXT NOT NULL DEFAULT 'skill',
  title         TEXT NOT NULL,
  institution   TEXT,
  issued_date   DATE,
  expiry_date   DATE,
  level         TEXT,
  notes         TEXT,
  is_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_professional_tenant_employee_idx ON hr_employee_professional(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_employee_bank_accounts (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  bank_name      TEXT,
  account_holder TEXT,
  account_number TEXT,
  iban           TEXT,
  swift          TEXT,
  currency       TEXT NOT NULL DEFAULT 'USD',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_bank_accounts_tenant_employee_idx ON hr_employee_bank_accounts(tenant_id, employee_id);

-- ── 4. Org structure (3.3.3) ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_business_units (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  code                  TEXT,
  parent_business_unit_id UUID REFERENCES hr_business_units(id),
  branch_id             UUID,
  owner_employee_id     UUID,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_business_units_tenant_idx ON hr_business_units(tenant_id);

CREATE TABLE IF NOT EXISTS hr_positions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  title                 TEXT NOT NULL,
  department_id         UUID REFERENCES hr_departments(id),
  parent_position_id    UUID REFERENCES hr_positions(id),
  grade                 TEXT,
  reports_to_position_id UUID REFERENCES hr_positions(id),
  description           TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_positions_tenant_idx ON hr_positions(tenant_id);
CREATE INDEX IF NOT EXISTS hr_positions_department_idx ON hr_positions(department_id);

CREATE TABLE IF NOT EXISTS hr_reporting_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  manager_id    UUID,
  report_type   TEXT NOT NULL DEFAULT 'primary',
  effective_from DATE,
  effective_to  DATE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_reporting_lines_tenant_employee_idx ON hr_reporting_lines(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_cost_centers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  department_id   UUID REFERENCES hr_departments(id),
  owner_employee_id UUID,
  budget_amount   NUMERIC(15,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'USD',
  budget_period   TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_cost_centers_tenant_idx ON hr_cost_centers(tenant_id);

-- ── 5. Attendance & time (3.3.4) ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_shifts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  code          TEXT,
  start_time    TIME NOT NULL,
  end_time      TIME NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  is_overnight  BOOLEAN NOT NULL DEFAULT FALSE,
  weekdays      INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5}',
  branch_id     UUID,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_shifts_tenant_idx ON hr_shifts(tenant_id);

CREATE TABLE IF NOT EXISTS hr_employee_shift_assignments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  shift_id       UUID NOT NULL REFERENCES hr_shifts(id) ON DELETE CASCADE,
  effective_from DATE,
  effective_to   DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_shift_assignments_tenant_employee_idx ON hr_employee_shift_assignments(tenant_id, employee_id);
CREATE INDEX IF NOT EXISTS hr_employee_shift_assignments_shift_idx ON hr_employee_shift_assignments(shift_id);

CREATE TABLE IF NOT EXISTS hr_holidays (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  holiday_date  DATE NOT NULL,
  country       TEXT,
  region        TEXT,
  branch_id     UUID,
  is_recurring  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_holidays_tenant_date_idx ON hr_holidays(tenant_id, holiday_date);

CREATE TABLE IF NOT EXISTS hr_overtime_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  employee_id     UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  date            DATE NOT NULL,
  hours           NUMERIC(5,2),
  rate_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.5,
  reason          TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  approved_by_id  UUID,
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_overtime_requests_tenant_employee_idx ON hr_overtime_requests(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_attendance_corrections (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  attendance_id  UUID NOT NULL REFERENCES hr_attendance(id) ON DELETE CASCADE,
  employee_id    UUID,
  requested_by   UUID,
  reason         TEXT,
  old_values     JSONB,
  new_values     JSONB,
  status         TEXT NOT NULL DEFAULT 'pending',
  approved_by_id UUID,
  approved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_attendance_corrections_tenant_attendance_idx ON hr_attendance_corrections(tenant_id, attendance_id);

CREATE TABLE IF NOT EXISTS hr_timesheets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  period_start  DATE,
  period_end    DATE,
  total_hours   NUMERIC(8,2) NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft',
  approved_by_id UUID,
  approved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_timesheets_tenant_employee_idx ON hr_timesheets(tenant_id, employee_id);

-- ── 6. Leave (3.3.5) ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_leave_types (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  code                    TEXT NOT NULL,
  name                    TEXT NOT NULL,
  category                TEXT NOT NULL DEFAULT 'annual',
  is_paid                 BOOLEAN NOT NULL DEFAULT TRUE,
  max_days_per_year       NUMERIC(6,2),
  carry_over_max_days     NUMERIC(6,2),
  carry_over_expiry_months INTEGER,
  requires_approval       BOOLEAN NOT NULL DEFAULT TRUE,
  approval_levels         INTEGER NOT NULL DEFAULT 1,
  min_notice_days         INTEGER NOT NULL DEFAULT 0,
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX hr_leave_types_tenant_code_uniq ON hr_leave_types(tenant_id, code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS hr_leave_approvals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  leave_request_id UUID NOT NULL REFERENCES hr_leave_requests(id) ON DELETE CASCADE,
  approver_id     UUID,
  level           INTEGER NOT NULL DEFAULT 1,
  decision        TEXT NOT NULL DEFAULT 'approved',
  comment         TEXT,
  decided_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_leave_approvals_tenant_request_idx ON hr_leave_approvals(tenant_id, leave_request_id);

CREATE TABLE IF NOT EXISTS hr_leave_blackout_periods (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  reason        TEXT,
  branch_id     UUID,
  department_id UUID,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_leave_blackout_periods_tenant_idx ON hr_leave_blackout_periods(tenant_id);

-- ── 7. Payroll (3.3.6) ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_salary_components (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  component_type TEXT NOT NULL DEFAULT 'basic',
  name           TEXT NOT NULL,
  amount         NUMERIC(15,2) NOT NULL DEFAULT 0,
  is_recurring   BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE,
  effective_to   DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_salary_components_tenant_employee_idx ON hr_salary_components(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_payroll_approvals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
  approver_id    UUID,
  level          INTEGER NOT NULL DEFAULT 1,
  decision       TEXT NOT NULL DEFAULT 'approved',
  comment        TEXT,
  decided_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_payroll_approvals_tenant_run_idx ON hr_payroll_approvals(tenant_id, payroll_run_id);

CREATE TABLE IF NOT EXISTS hr_payroll_adjustments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
  employee_id    UUID,
  adjustment_type TEXT,
  amount         NUMERIC(15,2) NOT NULL DEFAULT 0,
  reason         TEXT,
  created_by     UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_payroll_adjustments_tenant_run_idx ON hr_payroll_adjustments(tenant_id, payroll_run_id);

-- ── 8. Performance (3.3.8) ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_review_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  sections      JSONB,
  competencies  JSONB,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_review_templates_tenant_idx ON hr_review_templates(tenant_id);

CREATE TABLE IF NOT EXISTS hr_review_assignments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  review_id     UUID NOT NULL REFERENCES hr_performance_reviews(id) ON DELETE CASCADE,
  reviewer_id   UUID,
  role          TEXT NOT NULL DEFAULT 'manager',
  status        TEXT NOT NULL DEFAULT 'pending',
  rating        INTEGER,
  feedback      TEXT,
  submitted_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_review_assignments_tenant_review_idx ON hr_review_assignments(tenant_id, review_id);

-- ── 9. Learning (3.3.9) ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_learning_paths (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  course_ids    UUID[] NOT NULL DEFAULT '{}',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_learning_paths_tenant_idx ON hr_learning_paths(tenant_id);

CREATE TABLE IF NOT EXISTS hr_certifications (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  issuer         TEXT,
  issue_date     DATE,
  expiry_date    DATE,
  credential_url TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_certifications_tenant_employee_idx ON hr_certifications(tenant_id, employee_id);

-- ── 10. Assets (3.3.10) ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_employee_assets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  asset_type     TEXT NOT NULL DEFAULT 'other',
  asset_name     TEXT NOT NULL,
  serial_number  TEXT,
  provider       TEXT,
  status         TEXT NOT NULL DEFAULT 'assigned',
  assigned_at    TIMESTAMPTZ,
  returned_at    TIMESTAMPTZ,
  condition      TEXT,
  damage_report  JSONB,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_assets_tenant_employee_idx ON hr_employee_assets(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_asset_assignments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  asset_id            UUID NOT NULL REFERENCES hr_employee_assets(id) ON DELETE CASCADE,
  employee_id         UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  assigned_at         TIMESTAMPTZ NOT NULL,
  returned_at         TIMESTAMPTZ,
  condition_on_assign TEXT,
  condition_on_return TEXT,
  created_by          UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_asset_assignments_tenant_asset_idx ON hr_asset_assignments(tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS hr_asset_assignments_tenant_employee_idx ON hr_asset_assignments(tenant_id, employee_id);

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: enum values added via ALTER TYPE cannot be dropped here; the added
-- hr_leave_type 'parental' (legacy) is preserved in the DB.

DROP INDEX IF EXISTS hr_asset_assignments_tenant_employee_idx;
DROP INDEX IF EXISTS hr_asset_assignments_tenant_asset_idx;
DROP TABLE IF EXISTS hr_asset_assignments;
DROP TABLE IF EXISTS hr_employee_assets;

DROP INDEX IF EXISTS hr_certifications_tenant_employee_idx;
DROP TABLE IF EXISTS hr_certifications;

DROP INDEX IF EXISTS hr_learning_paths_tenant_idx;
DROP TABLE IF EXISTS hr_learning_paths;

DROP INDEX IF EXISTS hr_review_assignments_tenant_review_idx;
DROP TABLE IF EXISTS hr_review_assignments;

DROP INDEX IF EXISTS hr_review_templates_tenant_idx;
DROP TABLE IF EXISTS hr_review_templates;

DROP INDEX IF EXISTS hr_payroll_adjustments_tenant_run_idx;
DROP TABLE IF EXISTS hr_payroll_adjustments;

DROP INDEX IF EXISTS hr_payroll_approvals_tenant_run_idx;
DROP TABLE IF EXISTS hr_payroll_approvals;

DROP INDEX IF EXISTS hr_salary_components_tenant_employee_idx;
DROP TABLE IF EXISTS hr_salary_components;

DROP INDEX IF EXISTS hr_leave_blackout_periods_tenant_idx;
DROP TABLE IF EXISTS hr_leave_blackout_periods;

DROP INDEX IF EXISTS hr_leave_approvals_tenant_request_idx;
DROP TABLE IF EXISTS hr_leave_approvals;

DROP INDEX IF EXISTS hr_leave_types_tenant_code_uniq;
DROP TABLE IF EXISTS hr_leave_types;

DROP INDEX IF EXISTS hr_timesheets_tenant_employee_idx;
DROP TABLE IF EXISTS hr_timesheets;

DROP INDEX IF EXISTS hr_attendance_corrections_tenant_attendance_idx;
DROP TABLE IF EXISTS hr_attendance_corrections;

DROP INDEX IF EXISTS hr_overtime_requests_tenant_employee_idx;
DROP TABLE IF EXISTS hr_overtime_requests;

DROP INDEX IF EXISTS hr_holidays_tenant_date_idx;
DROP TABLE IF EXISTS hr_holidays;

DROP INDEX IF EXISTS hr_employee_shift_assignments_shift_idx;
DROP INDEX IF EXISTS hr_employee_shift_assignments_tenant_employee_idx;
DROP TABLE IF EXISTS hr_employee_shift_assignments;

DROP INDEX IF EXISTS hr_shifts_tenant_idx;
DROP TABLE IF EXISTS hr_shifts;

DROP INDEX IF EXISTS hr_cost_centers_tenant_idx;
DROP TABLE IF EXISTS hr_cost_centers;

DROP INDEX IF EXISTS hr_reporting_lines_tenant_employee_idx;
DROP TABLE IF EXISTS hr_reporting_lines;

DROP INDEX IF EXISTS hr_positions_department_idx;
DROP INDEX IF EXISTS hr_positions_tenant_idx;
DROP TABLE IF EXISTS hr_positions;

DROP INDEX IF EXISTS hr_business_units_tenant_idx;
DROP TABLE IF EXISTS hr_business_units;

DROP INDEX IF EXISTS hr_employee_bank_accounts_tenant_employee_idx;
DROP TABLE IF EXISTS hr_employee_bank_accounts;

DROP INDEX IF EXISTS hr_employee_professional_tenant_employee_idx;
DROP TABLE IF EXISTS hr_employee_professional;

DROP INDEX IF EXISTS hr_emergency_contacts_tenant_employee_idx;
DROP TABLE IF EXISTS hr_emergency_contacts;

DROP INDEX IF EXISTS hr_employee_documents_tenant_employee_idx;
DROP TABLE IF EXISTS hr_employee_documents;

DROP INDEX IF EXISTS hr_offers_tenant_applicant_idx;
DROP TABLE IF EXISTS hr_offers;

DROP INDEX IF EXISTS hr_interview_feedback_tenant_interview_idx;
DROP TABLE IF EXISTS hr_interview_feedback;

DROP INDEX IF EXISTS hr_interviews_tenant_applicant_idx;
DROP TABLE IF EXISTS hr_interviews;

DROP INDEX IF EXISTS hr_job_templates_tenant_idx;
DROP TABLE IF EXISTS hr_job_templates;

DROP INDEX IF EXISTS hr_employees_tenant_email_active_uniq;

ALTER TABLE hr_payslips
  DROP COLUMN IF EXISTS payment_status,
  DROP COLUMN IF EXISTS benefits_amount,
  DROP COLUMN IF EXISTS social_security_amount,
  DROP COLUMN IF EXISTS tax_amount,
  DROP COLUMN IF EXISTS earnings;

ALTER TABLE hr_payroll_runs
  DROP COLUMN IF EXISTS notes,
  DROP COLUMN IF EXISTS adjustment_run,
  DROP COLUMN IF EXISTS previous_run_id,
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS locked,
  DROP COLUMN IF EXISTS approved_at,
  DROP COLUMN IF EXISTS approved_by_id,
  DROP COLUMN IF EXISTS currency;

ALTER TABLE hr_employee_benefits
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS cancelled_by_id,
  DROP COLUMN IF EXISTS status;

ALTER TABLE hr_benefits
  DROP COLUMN IF EXISTS auto_enroll,
  DROP COLUMN IF EXISTS eligibility_rule,
  DROP COLUMN IF EXISTS eligibility_job_levels,
  DROP COLUMN IF EXISTS branch_id;

ALTER TABLE hr_performance_reviews
  DROP COLUMN IF EXISTS period_end,
  DROP COLUMN IF EXISTS period_start,
  DROP COLUMN IF EXISTS reviewer_count,
  DROP COLUMN IF EXISTS self_review,
  DROP COLUMN IF EXISTS manager_review,
  DROP COLUMN IF EXISTS promotion_recommendation,
  DROP COLUMN IF EXISTS comments,
  DROP COLUMN IF EXISTS template_id;

ALTER TABLE hr_attendance
  DROP COLUMN IF EXISTS notes,
  DROP COLUMN IF EXISTS correction_of_id,
  DROP COLUMN IF EXISTS shift_id,
  DROP COLUMN IF EXISTS longitude,
  DROP COLUMN IF EXISTS latitude,
  DROP COLUMN IF EXISTS source,
  DROP COLUMN IF EXISTS work_type,
  DROP COLUMN IF EXISTS overtime_hours,
  DROP COLUMN IF EXISTS break_minutes,
  DROP COLUMN IF EXISTS status;

ALTER TABLE hr_leave_requests
  DROP COLUMN IF EXISTS workflow_status,
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS approved_at,
  DROP COLUMN IF EXISTS required_approval_level,
  DROP COLUMN IF EXISTS approval_level,
  DROP COLUMN IF EXISTS reason;

ALTER TABLE hr_applicants
  DROP COLUMN IF EXISTS available_from,
  DROP COLUMN IF EXISTS expected_salary,
  DROP COLUMN IF EXISTS duplicate_of_id,
  DROP COLUMN IF EXISTS ai_parsed,
  DROP COLUMN IF EXISTS social_profiles,
  DROP COLUMN IF EXISTS portfolio_url,
  DROP COLUMN IF EXISTS certifications,
  DROP COLUMN IF EXISTS education,
  DROP COLUMN IF EXISTS experience,
  DROP COLUMN IF EXISTS skills,
  DROP COLUMN IF EXISTS source,
  DROP COLUMN IF EXISTS current_company,
  DROP COLUMN IF EXISTS title,
  DROP COLUMN IF EXISTS phone;

ALTER TABLE hr_job_postings
  DROP COLUMN IF EXISTS approved_at,
  DROP COLUMN IF EXISTS approved_by_id,
  DROP COLUMN IF EXISTS approval_status,
  DROP COLUMN IF EXISTS template_id,
  DROP COLUMN IF EXISTS required_certifications,
  DROP COLUMN IF EXISTS required_skills,
  DROP COLUMN IF EXISTS salary_currency,
  DROP COLUMN IF EXISTS max_salary,
  DROP COLUMN IF EXISTS min_salary,
  DROP COLUMN IF EXISTS hiring_manager_id,
  DROP COLUMN IF EXISTS branch_id,
  DROP COLUMN IF EXISTS department_id;

ALTER TABLE hr_departments
  DROP COLUMN IF EXISTS archived,
  DROP COLUMN IF EXISTS effective_to,
  DROP COLUMN IF EXISTS effective_from,
  DROP COLUMN IF EXISTS branch_id,
  DROP COLUMN IF EXISTS code;

ALTER TABLE hr_employees
  DROP COLUMN IF EXISTS deleted_at,
  DROP COLUMN IF EXISTS salary_grade,
  DROP COLUMN IF EXISTS address,
  DROP COLUMN IF EXISTS profile_photo_url,
  DROP COLUMN IF EXISTS tax_identifier,
  DROP COLUMN IF EXISTS passport_expiry,
  DROP COLUMN IF EXISTS passport_number,
  DROP COLUMN IF EXISTS national_id,
  DROP COLUMN IF EXISTS marital_status,
  DROP COLUMN IF EXISTS gender,
  DROP COLUMN IF EXISTS date_of_birth,
  DROP COLUMN IF EXISTS phone;
