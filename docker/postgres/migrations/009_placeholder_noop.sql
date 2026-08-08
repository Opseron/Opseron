-- =============================================================================
-- Migration 009: Placeholder (numbering gap filler) — no schema change
--
-- 009 was skipped when 008 (auth security port) was immediately followed by
-- 010 (CRM accounts/contacts). This reserved file restores sequential
-- migration numbering so --status / ledger ordering is contiguous (001..019).
--
-- It is an intentional no-op: no SQL is executed, so applying it is safe on
-- both fresh databases and existing databases that already applied 010+.
-- The ledger simply records version 009 with this file's SHA-256 checksum.
--
-- Owner:    Platform team
-- Purpose:  Fill the missing 009 migration number (no schema effect)
-- Rollback: node scripts/apply-db-migrations.mjs --down 009
-- =============================================================================

-- (no-op — reserved placeholder, nothing to apply)

-- DOWN
-- (no-op — nothing to roll back)
