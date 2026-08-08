-- =============================================================================
-- Migration 043: ticket_comments.author_id nullable (customer portal replies).
--
-- Root cause:
--   The customer portal reply endpoint (POST /tickets/:id/portal-reply) is a
--   PUBLIC path — the portal has no authenticated user session. The frontend
--   (CustomerPortal.tsx) sends `authorId: "customer"`, but the shared schema
--   declares author_id UUID NOT NULL -> SQLSTATE 22P02 (invalid uuid) on every
--   portal reply (HTTP 500). Portal customers are not users, so there is no
--   real user UUID to store; making the column nullable is the honest model.
--
--   The route now coerces a non-UUID authorId to NULL (NULL only when the
--   request is unauthenticated or supplies no valid user UUID). Admin/internal
--   comment creation always passes a real user UUID and is unaffected.
--
-- Idempotent; mirrors init.sql ticket_comments definition.
--
-- Owner:    Platform — support domain audit wave 2
-- Purpose:  Unblock customer portal replies (was 500).
-- Rollback: node scripts/apply-db-migrations.mjs --down 043
-- =============================================================================

ALTER TABLE ticket_comments ALTER COLUMN author_id DROP NOT NULL;

-- =============================================================================
-- DOWN
-- =============================================================================
-- ALTER TABLE ticket_comments ALTER COLUMN author_id SET NOT NULL;
