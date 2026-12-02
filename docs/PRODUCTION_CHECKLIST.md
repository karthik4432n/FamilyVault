# FamilyVault — Production Deployment Checklist

Use this checklist before sharing FamilyVault with your family.

## 1. Supabase Database & Storage

- [ ] Create a dedicated Supabase project.
- [ ] Run migrations in order in **Supabase SQL Editor**:
  1. [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql)
  2. [`supabase/migrations/0002_rls_and_storage_policies.sql`](../supabase/migrations/0002_rls_and_storage_policies.sql)
  3. [`supabase/migrations/0003_permission_hardening.sql`](../supabase/migrations/0003_permission_hardening.sql)
  4. [`supabase/migrations/0004_service_role_grants.sql`](../supabase/migrations/0004_service_role_grants.sql)
  5. [`supabase/migrations/0005_shared_family_documents.sql`](../supabase/migrations/0005_shared_family_documents.sql)
- [ ] Confirm the `family-documents` storage bucket exists and is set to **Private** (`public = false`).
- [ ] Create Supabase Auth email/password accounts for each family member and the Common Family Account.
- [ ] Link each Auth user UUID in `public.families` and `public.profiles` using a copy of [`supabase/seed.example.sql`](../supabase/seed.example.sql).

## 2. Environment Variables & Secrets

- [ ] Never commit `.env.local` or any service-role keys to git.
- [ ] Configure in local `.env.local` (for local verification) and in **Vercel → Project Settings → Environment Variables**:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` (server-only)

## 3. Live Security Verification

Run the real Supabase RLS, trigger, and Storage policy integration suite before launch:

```bash
npm run test:integration
```

Also verify the automated local test suites:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
```

## 4. Vercel Deployment Notes

- [ ] Deploy the repository on Vercel (`vercel.json` configures `maxDuration: 30` for document uploads).
- [ ] Update **Supabase Authentication → URL Configuration → Site URL** to your production `https://...` Vercel domain.
- [ ] Check `/api/health` after deploy (`supabaseConfigured` must be `true`).
- [ ] Note on Vercel request body limits: Standard Vercel Serverless Functions enforce a `4.5 MB` HTTP request body limit on Hobby/Pro plans. While FamilyVault's validation and Supabase Storage bucket support up to `25 MB`, uploads larger than `4.5 MB` on Vercel require either hosting on a platform without a `4.5 MB` proxy body cap or adding a signed-upload-URL flow if >4.5 MB files are expected on Vercel.
