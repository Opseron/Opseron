-- =============================================================================
-- Migration 019: Leads — website & industry info fields
--
--  1. leads gains website / industry TEXT columns so the Lead Management
--     checklist (3.1.1) "company info / website / industry" coverage has a
--     backing store. The leads app UI (LeadSidePanel inline saveField) already
--     sends these keys via PATCH /leads/:id, but the columns did not exist so
--     the updates were silently dropped.
--
-- Mirrors the leads section of docker/postgres/init.sql.
--
-- Owner:    Agent 1 — Leads/Opportunities/Forecast Backend
-- Purpose:  Lead company-info field coverage (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 019
-- =============================================================================

-- ── 1. leads: website + industry ──────────────────────────────────────────────
ALTER TABLE leads ADD COLUMN IF NOT EXISTS website  TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS industry TEXT;
