# FamilyVault — Supabase & Vercel Setup Guide

## 1. Create a Supabase Project

1. Sign in to [Supabase](https://supabase.com/) and create a new project.
2. Wait for the database and storage services to finish provisioning.

## 2. Run Database & Storage Migrations

Open **SQL Editor** in your Supabase dashboard and run the migration files in order:

1. [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql)
2. [`supabase/migrations/0002_rls_and_storage_policies.sql`](../supabase/migrations/0002_rls_and_storage_policies.sql)
3. [`supabase/migrations/0003_permission_hardening.sql`](../supabase/migrations/0003_permission_hardening.sql)
4. [`supabase/migrations/0004_service_role_grants.sql`](../supabase/migrations/0004_service_role_grants.sql)
5. [`supabase/migrations/0005_shared_family_documents.sql`](../supabase/migrations/0005_shared_family_documents.sql)

This creates:
- `public.families`, `public.profiles`, `public.documents` with foreign keys, constraints, and immutability triggers.
- Strict Row Level Security (RLS) isolating each family and preventing individual members from seeing each other's files.
- A private storage bucket (`family-documents`, 25 MB limit, restricted MIME types) with storage RLS policies.
- Database- and storage-level `DELETE` denial for the common `family` account.

## 3. Create Family Accounts

1. Go to **Authentication → Users → Add user** in Supabase.
2. Create an email/password account for each family member (e.g., Dad, Mom, Karthik, Sister) and one for the Common Family Account.
3. Copy their Auth User UUIDs into a copy of [`supabase/seed.example.sql`](../supabase/seed.example.sql) and run it in the SQL Editor.
4. You can add more family members anytime by creating another Auth user and inserting a row into `public.profiles` with the same `family_id` and `role = 'individual'`.

## 4. Configure Environment Variables

Copy `.env.local.example` to `.env.local`:

```bash
cp .env.local.example .env.local
```

Fill in values from **Supabase Project Settings → API**:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — never prefix with `NEXT_PUBLIC_`)

## 5. Run Live Security & RLS Integration Tests

Once your Supabase project is configured and migrations `0001`–`0003` are applied, verify PostgreSQL RLS, triggers, and private Storage policies against your live Supabase instance:

```bash
npm run test:integration
```

## 6. Run Locally

```bash
npm install
npm run dev
```

## 7. Deploy to Vercel

1. Import the repository into [Vercel](https://vercel.com/).
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in **Project Settings → Environment Variables**.
3. Deploy. In Supabase **Authentication → URL Configuration**, set your production Vercel URL as the Site URL.
