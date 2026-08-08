-- Migration: Add missing columns to notifications table
-- Date: 2026-05-07
-- Description: Adds archived_at, routing_url, mentions, and tags columns to notifications table

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS routing_url text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS mentions text[] DEFAULT ARRAY[]::text[];
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS tags text[] DEFAULT ARRAY[]::text[];
