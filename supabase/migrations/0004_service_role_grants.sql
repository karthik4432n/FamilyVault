-- ==============================================================================
-- Migration 0004: Explicit Schema & Table Grants for service_role
-- ==============================================================================
-- Ensures backend administrative operations (orphan storage rollback on failed
-- common-account uploads and live integration tests) have explicit privileges
-- alongside authenticated user RLS grants.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON TABLE
  public.families,
  public.profiles,
  public.documents
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
