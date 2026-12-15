---
trigger: model_decision
description: FamilyVault architecture, file map, database, deployment and known limits. Read before any FamilyVault code change.
---

# FamilyVault Project Memory

## Stack
- **Framework**: Next.js `16.4.6` (App Router, `src/proxy.ts`), React `19.3.0`, TypeScript `^5`
- **UI**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `shadcn` (`^4.23.1`), `@base-ui/react`, `lucide-react`, `next-themes`, `sonner`, `tw-animate-css`
- **Backend / Auth / Storage**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`) — Postgres + RLS, Email/Password Auth, private Storage (`family-documents`)
- **Validation & Safety**: `zod` `^4.6.7`, `server-only`
- **Testing & Quality**: Vitest `^5.1.2`, Testing Library, `jsdom`, `playwright-core`, ESLint `^9` (`eslint-config-next`)

## File map (path -> purpose)
- `src/proxy.ts` -> Next.js request proxy (replaces legacy `middleware.ts`)
- `src/app/layout.tsx`, `globals.css`, `loading.tsx`, `manifest.ts`, `page.tsx` -> Root layout, Tailwind v4 styles, PWA manifest, entry page
- `src/app/login/page.tsx`, `setup/page.tsx`, `profile/page.tsx` -> Sign-in, setup, and user profile pages
- `src/app/documents/page.tsx`, `upload/page.tsx` (+ `loading.tsx`) -> Vault document browser and upload pages
- `src/app/api/auth/{login,logout,me}/route.ts` -> Login, logout, and active user/profile session endpoints
- `src/app/api/documents/route.ts`, `[id]/route.ts` -> List/create and get/rename/delete document endpoints
- `src/app/api/documents/upload-url/route.ts` -> Signed upload URL generation endpoint
- `src/app/api/documents/signed-urls/route.ts`, `[id]/signed-url/route.ts` -> Batch and single signed preview/download URL endpoints
- `src/app/api/families/members/route.ts`, `api/health/route.ts` -> Family member list and `/api/health` (`supabaseConfigured` probe)
- `src/components/auth/login-form.tsx`, `src/components/theme-provider.tsx` -> Login form and theme provider
- `src/components/ui/*` -> `shadcn`/Base UI primitives (`alert-dialog`, `badge`, `button`, `card`, `dialog`, `dropdown-menu`, `input`, `label`, `select`, `separator`, `skeleton`, `sonner`)
- `src/components/vault/*` -> `app-shell.tsx`, `brand-logo.tsx`, `document-browser.tsx`, `document-card.tsx`, `document-dialogs.tsx`, `document-icon.tsx`, `install-app-tip.tsx`, `loading-skeletons.tsx`, `theme-toggle.tsx`, `upload-form.tsx`
- `src/lib/auth/{permissions,session}.ts` -> Role/family authorization checks and server session loading
- `src/lib/security/{file-signature,request-guards}.ts` -> File magic-byte/signature verification and request guards
- `src/lib/storage/{batch-signed-urls,upload-helpers}.ts` -> Private Storage upload helpers and batched signed URLs
- `src/lib/supabase/{client,server,proxy}.ts` -> Supabase browser, server, and proxy clients
- `src/lib/validation/{auth,documents}.ts` -> Zod schemas for auth and document payloads
- `src/lib/{constants,env,env.server,format,preview-data,signed-url-client,utils,workspace-state}.ts` -> Env validation, formatting, constants, auto-renewing signed URL client, preview/workspace state
- `src/types/database.ts` -> Supabase database TypeScript definitions
- `supabase/migrations/0001..0005_*.sql`, `supabase/seed.example.sql` -> Ordered SQL migrations and seed template
- `tests/e2e/responsive-and-functional.mjs`, `tests/integration/supabase-permissions.integration.test.ts`, `**/__tests__/*` -> Playwright E2E, live Supabase RLS integration, and Vitest unit tests
- `docs/{SUPABASE_SETUP,PRODUCTION_CHECKLIST}.md`, `vercel.json`, `components.json` -> Setup/deploy guides, Vercel config, shadcn config

## Key flows
- **Auth**: Supabase email/password accounts linked in `public.families` and `public.profiles` (`individual` or common `family` role). Handled via `/api/auth/{login,logout,me}`, `src/lib/auth/{session,permissions}.ts`, and `src/proxy.ts`.
- **Upload**: `src/app/upload/page.tsx` + `upload-form.tsx` with `/api/documents/upload-url` and `/api/documents` (`file-signature.ts`, `upload-helpers.ts`, `validation/documents.ts`). Supported files are validated by extension, MIME type, and file content signature and stored unmodified in private bucket `family-documents`. Common `family` account can upload for any family member.
- **Shared documents**: Governed by `0005_shared_family_documents.sql`, RLS, and `permissions.ts`. `individual` accounts access only their own files; common `family` account can view, search, preview, download, upload for members, and rename family documents, while `DELETE` is blocked at API, RLS, trigger, and Storage policy levels. Access uses short-lived (`60s`) signed URLs renewed client-side (`signed-url-client.ts`).

## Database tables
- `public.families` — Family tenant records
- `public.profiles` — Auth user UUIDs mapped to `family_id` and `role` (`'individual'` | `'family'`)
- `public.documents` — Document metadata, ownership, and shared family visibility
- Storage bucket `family-documents` — Private (`public = false`), `25 MB` max, restricted MIME types, RLS + delete denial for common `family` role
- Migrations (apply in order):
  1. `0001_initial_schema.sql`
  2. `0002_rls_and_storage_policies.sql`
  3. `0003_permission_hardening.sql`
  4. `0004_service_role_grants.sql`
  5. `0005_shared_family_documents.sql`

## Commands
- `npm run dev` / `npm run build` / `npm run start` — Next.js dev server, production build, and start
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint`
- `npm run test` / `npm run test:watch` — Vitest unit/component suite
- `npm run test:integration` — Live Supabase RLS, trigger, and Storage integration tests
- `npm run test:e2e` — Playwright responsive & functional E2E (`tests/e2e/responsive-and-functional.mjs`)

## Deployment
- Target: **Vercel** + **Supabase** (`vercel.json` sets `maxDuration: 30` and pins functions to `syd1`).
- Supabase project is in Sydney (`ap-southeast-2`); `vercel.json` pins functions to `syd1` to avoid India -> US -> Sydney latency.
- Env vars (see `.env.local.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only; never `NEXT_PUBLIC_`).
- Post-deploy: set Supabase Auth Site URL to the Vercel production URL and confirm `/api/health` returns `supabaseConfigured: true`.

## Design preferences
- Minimalist private cloud locker with dark/light theme support (`next-themes`, `theme-toggle.tsx`), Tailwind CSS v4, `shadcn/ui` (`@base-ui/react`), and `lucide-react` icons.
- Dark theme uses neutral charcoal (`#242424`) with near-black cards and no blue/navy tint; image previews adapt to each file's aspect ratio, not fixed-size boxes.
- PWA-capable (`src/app/manifest.ts`, `public/FamilyVault-logo-pack/`, `install-app-tip.tsx`), skeleton loaders (`loading-skeletons.tsx`), responsive across viewports.

## Known limits
- **Direct-to-Supabase uploads**: Uploads use signed direct-to-Supabase URLs (`/api/documents/upload-url`), bypassing Vercel's `4.5 MB` function body limit (supports up to `25 MB`); never route file bytes through an API route.
- **Allowed formats**: Only `PDF`, `JPG`, `JPEG`, `PNG`, `DOC`, `DOCX`, `XLS`, `XLSX` (validated by extension, MIME, and file signature; stored byte-for-byte without compression).
- **Signed URLs**: Expire in `60s`; previews/downloads rely on client-side auto-renewal (`signed-url-client.ts`).
- **Next.js `16.4.6`**: Breaking differences vs older Next.js (e.g., `src/proxy.ts`); consult `node_modules/next/dist/docs/` or Context7 before coding.

## Do not touch
- `.env.local` — never read, edit, or commit.
- `AGENTS.md` `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` block — auto-managed by `next dev`.
- Already-applied SQL migrations (`supabase/migrations/0001..0005_*.sql`) — check Supabase schema before DB changes, ask before any write, and add new migrations rather than mutating history or weakening `DELETE`/RLS/trigger protections.
