-- ==============================================================================
-- Migration 0002: Row Level Security (RLS) & Private Storage Bucket Policies
-- ==============================================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Helper functions in private schema (never exposed via public PostgREST API)
CREATE OR REPLACE FUNCTION private.current_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id
  FROM public.profiles
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_family_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT family_id
  FROM public.profiles
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_profile_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role
  FROM public.profiles
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_individual_in_family(
  target_profile_id uuid,
  target_family_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = target_profile_id
      AND family_id = target_family_id
      AND role = 'individual'
  );
$$;

-- ------------------------------------------------------------------------------
-- Enable RLS on all application tables
-- ------------------------------------------------------------------------------
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- Families policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS families_select_own ON public.families;
CREATE POLICY families_select_own
  ON public.families
  FOR SELECT
  TO authenticated
  USING (id = private.current_family_id());

-- ------------------------------------------------------------------------------
-- Profiles policies
-- Individual accounts can only read their own profile.
-- Common family account can read all profiles in its own family.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_scoped ON public.profiles;
CREATE POLICY profiles_select_scoped
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR (
      private.current_profile_role() = 'family'
      AND family_id = private.current_family_id()
    )
  );

-- ------------------------------------------------------------------------------
-- Documents policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS documents_select_scoped ON public.documents;
CREATE POLICY documents_select_scoped
  ON public.documents
  FOR SELECT
  TO authenticated
  USING (
    family_id = private.current_family_id()
    AND (
      (
        private.current_profile_role() = 'individual'
        AND owner_profile_id = private.current_profile_id()
      )
      OR private.current_profile_role() = 'family'
    )
  );

DROP POLICY IF EXISTS documents_insert_scoped ON public.documents;
CREATE POLICY documents_insert_scoped
  ON public.documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    family_id = private.current_family_id()
    AND uploaded_by = private.current_profile_id()
    AND (
      (
        private.current_profile_role() = 'individual'
        AND owner_profile_id = private.current_profile_id()
      )
      OR (
        private.current_profile_role() = 'family'
        AND private.is_individual_in_family(owner_profile_id, family_id)
      )
    )
  );

DROP POLICY IF EXISTS documents_update_scoped ON public.documents;
CREATE POLICY documents_update_scoped
  ON public.documents
  FOR UPDATE
  TO authenticated
  USING (
    family_id = private.current_family_id()
    AND (
      (
        private.current_profile_role() = 'individual'
        AND owner_profile_id = private.current_profile_id()
      )
      OR private.current_profile_role() = 'family'
    )
  )
  WITH CHECK (
    family_id = private.current_family_id()
    AND (
      (
        private.current_profile_role() = 'individual'
        AND owner_profile_id = private.current_profile_id()
      )
      OR private.current_profile_role() = 'family'
    )
  );

-- Common family account is strictly prohibited from deleting documents.
DROP POLICY IF EXISTS documents_delete_individual_only ON public.documents;
CREATE POLICY documents_delete_individual_only
  ON public.documents
  FOR DELETE
  TO authenticated
  USING (
    private.current_profile_role() = 'individual'
    AND family_id = private.current_family_id()
    AND owner_profile_id = private.current_profile_id()
  );

-- Defense-in-depth trigger preventing family role deletion even under elevated contexts with auth.uid()
CREATE OR REPLACE FUNCTION public.block_family_account_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND private.current_profile_role() <> 'individual' THEN
    RAISE EXCEPTION 'Common family accounts are not permitted to delete documents.'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_family_delete ON public.documents;
CREATE TRIGGER trg_block_family_delete
  BEFORE DELETE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.block_family_account_delete();

-- ------------------------------------------------------------------------------
-- Private Storage Bucket: family-documents
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'family-documents',
  'family-documents',
  false,
  26214400,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage path format: {family_id}/{owner_profile_id}/{document_id}/{filename}
DROP POLICY IF EXISTS storage_family_docs_select ON storage.objects;
CREATE POLICY storage_family_docs_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'family-documents'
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

-- Note: No UPDATE policy on storage.objects for family-documents so original bytes stay immutable.

-- Common family account is strictly prohibited from deleting storage objects.
DROP POLICY IF EXISTS storage_family_docs_delete_individual_only ON storage.objects;
CREATE POLICY storage_family_docs_delete_individual_only
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'family-documents'
    AND private.current_profile_role() = 'individual'
    AND array_length(storage.foldername(name), 1) = 3
    AND (storage.foldername(name))[1] = private.current_family_id()::text
    AND (storage.foldername(name))[2] = private.current_profile_id()::text
  );
