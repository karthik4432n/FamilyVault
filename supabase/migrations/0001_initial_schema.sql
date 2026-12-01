-- ==============================================================================
-- Migration 0001: FamilyVault Core Schema, Constraints, Indexes, and Triggers
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Families table: isolates each family's profiles and documents
CREATE TABLE IF NOT EXISTS public.families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Profiles table: links Supabase Auth users to a family and role
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 100),
  role text NOT NULL CHECK (role IN ('individual', 'family')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_family_id
  ON public.profiles (family_id);

CREATE INDEX IF NOT EXISTS idx_profiles_auth_user_id
  ON public.profiles (auth_user_id);

-- 3. Documents table: stores metadata for private immutable files in Storage
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  owner_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  original_filename text NOT NULL CHECK (char_length(trim(original_filename)) BETWEEN 1 AND 255),
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 160),
  storage_path text NOT NULL UNIQUE CHECK (char_length(trim(storage_path)) > 0),
  mime_type text NOT NULL CHECK (
    mime_type IN (
      'application/pdf',
      'image/jpeg',
      'image/png',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  ),
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 26214400),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_family_owner_created
  ON public.documents (family_id, owner_profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_family_created
  ON public.documents (family_id, created_at DESC);

-- 4. Integrity & immutability trigger for documents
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

    IF v_owner_role <> 'individual' THEN
      RAISE EXCEPTION 'Document owner_profile_id must belong to an individual family member.';
    END IF;

    SELECT family_id
      INTO v_uploader_family
      FROM public.profiles
      WHERE id = NEW.uploaded_by;

    IF v_uploader_family IS NULL OR v_uploader_family <> NEW.family_id THEN
      RAISE EXCEPTION 'Uploader must belong to the same family.';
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
    -- Preserve original file metadata and ownership immutability; only display_name may change
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.family_id IS DISTINCT FROM OLD.family_id
       OR NEW.owner_profile_id IS DISTINCT FROM OLD.owner_profile_id
       OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by
       OR NEW.original_filename IS DISTINCT FROM OLD.original_filename
       OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
       OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
       OR NEW.file_size IS DISTINCT FROM OLD.file_size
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

DROP TRIGGER IF EXISTS trg_documents_integrity ON public.documents;
CREATE TRIGGER trg_documents_integrity
  BEFORE INSERT OR UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_document_integrity();
