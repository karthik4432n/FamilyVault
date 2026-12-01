-- ==============================================================================
-- FamilyVault Example Seed Script (DO NOT COMMIT REAL CREDENTIALS OR USER IDS)
-- ==============================================================================
-- Prerequisites:
-- 1. Create the Supabase Auth users in Authentication -> Users (e.g., email + password):
--    - Dad
--    - Mom
--    - Karthik
--    - Sister
--    - Family Common Account (shared login)
-- 2. Copy each created user's UUID from `auth.users` and replace the placeholders below.
-- 3. Run this script in the Supabase SQL Editor.

DO $$
DECLARE
  v_family_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.families (id, name)
  VALUES (v_family_id, 'Our Family Vault');

  -- Individual family member profiles
  INSERT INTO public.profiles (auth_user_id, family_id, full_name, role)
  VALUES
    ('00000000-0000-0000-0000-000000000001', v_family_id, 'Dad', 'individual'),
    ('00000000-0000-0000-0000-000000000002', v_family_id, 'Mom', 'individual'),
    ('00000000-0000-0000-0000-000000000003', v_family_id, 'Karthik', 'individual'),
    ('00000000-0000-0000-0000-000000000004', v_family_id, 'Sister', 'individual'),
    -- Common family account (can view/upload/rename/download all family docs, cannot delete)
    ('00000000-0000-0000-0000-000000000005', v_family_id, 'Family Account', 'family');
END $$;
