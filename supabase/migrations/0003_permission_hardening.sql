-- ==============================================================================
-- Migration 0003: Profile Immutability & Permission Hardening
-- ==============================================================================

-- 1. Explicitly restrict table privileges so authenticated/anon users can never
--    insert, update, or delete families or profiles directly.
REVOKE ALL ON public.families FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.families FROM authenticated;
GRANT SELECT ON public.families TO authenticated;

REVOKE ALL ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;

REVOKE ALL ON public.documents FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;

-- 2. Defense-in-depth trigger preventing modification of role, family_id, or identity
--    on public.profiles even if an UPDATE policy is ever added in the future.
CREATE OR REPLACE FUNCTION public.enforce_profile_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.family_id IS DISTINCT FROM OLD.family_id
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Profile role, family_id, and identity cannot be modified.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_immutability ON public.profiles;
CREATE TRIGGER trg_profiles_immutability
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_immutability();

-- 3. Harden storage policies so null profile/family lookups can never match
DROP POLICY IF EXISTS storage_family_docs_select ON storage.objects;
CREATE POLICY storage_family_docs_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'family-documents'
    AND private.current_family_id() IS NOT NULL
    AND private.current_profile_id() IS NOT NULL
    AND array_length(storage.foldername(name), 1) = 3
    AND (storage.foldername(name))[1] = private.current_family_id()::text
    AND (
      (
        private.current_profile_role() = 'individual'
        AND (storage.foldername(name))[2] = private.current_profile_id()::text
      )
      OR private.current_profile_role() = 'family'
    )
  );

DROP POLICY IF EXISTS storage_family_docs_insert ON storage.objects;
CREATE POLICY storage_family_docs_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'family-documents'
    AND private.current_family_id() IS NOT NULL
    AND private.current_profile_id() IS NOT NULL
    AND array_length(storage.foldername(name), 1) = 3
    AND (storage.foldername(name))[1] = private.current_family_id()::text
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      (
        private.current_profile_role() = 'individual'
        AND (storage.foldername(name))[2] = private.current_profile_id()::text
      )
      OR (
        private.current_profile_role() = 'family'
        AND private.is_individual_in_family(
          ((storage.foldername(name))[2])::uuid,
          private.current_family_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_family_docs_delete_individual_only ON storage.objects;
CREATE POLICY storage_family_docs_delete_individual_only
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'family-documents'
    AND private.current_family_id() IS NOT NULL
    AND private.current_profile_id() IS NOT NULL
    AND private.current_profile_role() = 'individual'
    AND array_length(storage.foldername(name), 1) = 3
    AND (storage.foldername(name))[1] = private.current_family_id()::text
    AND (storage.foldername(name))[2] = private.current_profile_id()::text
  );
