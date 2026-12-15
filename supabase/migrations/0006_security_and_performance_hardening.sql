-- ==============================================================================
-- Migration 0006: Security & Performance Advisor Hardening
-- ==============================================================================
-- 1. Revoke direct execution of SECURITY DEFINER trigger functions in `public`
--    from PUBLIC, anon, and authenticated (Postgres invokes them via triggers).
-- 2. Wrap auth.uid() in (select auth.uid()) inside profiles_select_scoped so
--    Postgres evaluates it once per statement (initPlan) instead of per row.
-- 3. Add covering foreign-key indexes on public.documents(owner_profile_id) and
--    public.documents(uploaded_by).
-- ==============================================================================

-- 1. Restrict trigger function execute privileges
REVOKE ALL ON FUNCTION public.block_family_account_delete()
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.enforce_document_integrity()
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.enforce_profile_immutability()
  FROM PUBLIC, anon, authenticated;

-- 2. Optimize profiles_select_scoped RLS policy (preserve exact access logic)
DROP POLICY IF EXISTS profiles_select_scoped ON public.profiles;
CREATE POLICY profiles_select_scoped
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = (select auth.uid())
    OR (
      private.current_profile_role() = 'family'
      AND family_id = private.current_family_id()
    )
  );

-- 3. Add foreign-key indexes on public.documents
CREATE INDEX IF NOT EXISTS idx_documents_owner_profile_id
  ON public.documents (owner_profile_id);

CREATE INDEX IF NOT EXISTS idx_documents_uploaded_by
  ON public.documents (uploaded_by);
