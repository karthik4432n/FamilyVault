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
  6. [`supabase/migrations/0006_security_and_performance_hardening.sql`](../supabase/migrations/0006_security_and_performance_hardening.sql)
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
- [ ] Check `/api/health` after deploy (`supabaseConfigured` must be `true`, `database` must be `"ok"`).
- [ ] Direct-to-Supabase signed uploads: Files up to `25 MB` upload directly from the browser via `uploadToSignedUrl` (bypassing Vercel's `4.5 MB` serverless body limit) while preserving original bytes and quality.
- [ ] Server-side upload verification: `POST /api/documents` verifies stored `size`, `contentType`, and first-1 KB magic-byte signatures before inserting metadata, cleaning up uncommitted Storage objects on failure.
- [ ] Signed URL TTLs: Card thumbnails use a `300s` batch signed URL TTL (`THUMBNAIL_SIGNED_URL_TTL_SECONDS`) with one-time error refresh; single preview/download links use `60s` (`SIGNED_URL_TTL_SECONDS`) with auto-renewal.
