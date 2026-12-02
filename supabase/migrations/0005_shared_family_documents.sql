-- ==============================================================================
-- Migration 0005: Family-Shared Documents ("All Family Members")
-- ==============================================================================

-- 1. Track whether a document is shared with all members of the same family
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS is_shared_with_family boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_documents_family_shared_created
  ON public.documents (family_id, is_shared_with_family, created_at DESC);

-- 2. Update document integrity trigger to allow Common Family Account shared uploads
--    (owner_profile_id = family profile when is_shared_with_family = true) while
--    keeping ownership & file metadata immutable on updates.
CREATE OR REPLACE FUNCTION public.enforce_document_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_family uuid;
  v_owner_role text;
  v_uploader_family uuid;
  v_uploader_role text;
  v_expected_prefix text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT family_id, role
      INTO v_owner_family, v_owner_role
      FROM public.profiles
      WHERE id = NEW.owner_profile_id;

    IF v_owner_family IS NULL THEN
      RAISE EXCEPTION 'Target owner profile does not exist.';
    END IF;

    IF v_owner_family <> NEW.family_id THEN
      RAISE EXCEPTION 'Document owner must belong to the same family.';
    END IF;

    SELECT family_id, role
      INTO v_uploader_family, v_uploader_role
      FROM public.profiles
      WHERE id = NEW.uploaded_by;

    IF v_uploader_family IS NULL OR v_uploader_family <> NEW.family_id THEN
      RAISE EXCEPTION 'Uploader must belong to the same family.';
    END IF;

    IF v_owner_role = 'family' THEN
      IF v_uploader_role <> 'family' OR NEW.is_shared_with_family IS NOT TRUE THEN
        RAISE EXCEPTION 'Documents owned by the family account must be uploaded by the family account as shared.';
      END IF;
    ELSIF v_owner_role <> 'individual' THEN
      RAISE EXCEPTION 'Invalid document owner profile role.';
    END IF;

    v_expected_prefix := NEW.family_id::text || '/' || NEW.owner_profile_id::text || '/' || NEW.id::text || '/';
    IF left(NEW.storage_path, char_length(v_expected_prefix)) <> v_expected_prefix THEN
      RAISE EXCEPTION 'Invalid document storage_path scope.';
    END IF;

    NEW.display_name := trim(NEW.display_name);
    NEW.original_filename := trim(NEW.original_filename);
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.family_id IS DISTINCT FROM OLD.family_id
       OR NEW.owner_profile_id IS DISTINCT FROM OLD.owner_profile_id
       OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by
       OR NEW.original_filename IS DISTINCT FROM OLD.original_filename
       OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
       OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
       OR NEW.file_size IS DISTINCT FROM OLD.file_size
       OR NEW.is_shared_with_family IS DISTINCT FROM OLD.is_shared_with_family
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Document file metadata and ownership are immutable; only display_name can be updated.';
    END IF;

    NEW.display_name := trim(NEW.display_name);
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Helper to check if a storage object corresponds to a shared document in the caller's family
CREATE OR REPLACE FUNCTION private.is_shared_document_object(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.documents d
    WHERE d.storage_path = object_name
      AND d.family_id = private.current_family_id()
      AND d.is_shared_with_family = true
  );
$$;

-- 4. Update documents SELECT & INSERT RLS policies to support family-shared documents
DROP POLICY IF EXISTS documents_select_scoped ON public.documents;
CREATE POLICY documents_select_scoped
  ON public.documents
  FOR SELECT
  TO authenticated
  USING (
    family_id = private.current_family_id()
    AND (
      private.current_profile_role() = 'family'
      OR (
        private.current_profile_role() = 'individual'
        AND (
          owner_profile_id = private.current_profile_id()
          OR is_shared_with_family = true
        )
      )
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
        AND (
          private.is_individual_in_family(owner_profile_id, family_id)
          OR (
            owner_profile_id = private.current_profile_id()
            AND is_shared_with_family = true
          )
        )
      )
    )
  );

-- 5. Update storage SELECT & INSERT policies for shared documents (DELETE stays individual-owner only)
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
      private.current_profile_role() = 'family'
      OR (
        private.current_profile_role() = 'individual'
        AND (
          (storage.foldername(name))[2] = private.current_profile_id()::text
          OR private.is_shared_document_object(name)
        )
      )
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
        AND (
          private.is_individual_in_family(
            ((storage.foldername(name))[2])::uuid,
            private.current_family_id()
          )
          OR (storage.foldername(name))[2] = private.current_profile_id()::text
        )
      )
    )
  );
