# FamilyVault Core

Private family document locker (Next.js App Router + Supabase Postgres/Auth/Storage).
Full file map and domain overview: `.agents/rules/project-memory.md` (keep under 150 lines after structural changes).

## Project Invariants
- Roles in `public.profiles`: `individual` (own files only) and common `family` (view/search/preview/download/upload-for-members/rename family files).
- `DELETE` is blocked for common `family` role at API, RLS, DB trigger, and Storage policy levels.
- Uploads use signed direct-to-Supabase URLs (`/api/documents/upload-url`) to bypass Vercel's `4.5 MB` body limit (max `25 MB`); `POST /api/documents` verifies stored `size`, `contentType`, and first-1 KB Range magic bytes server-side.
- Card thumbnails batch-sign rendered docs only (`24/page`, `300s` TTL, 1x error refresh); single previews/downloads use `60s` signed URLs renewed client-side (`src/lib/signed-url-client.ts`).
- Query failures surface `src/app/error.tsx` (`retry()`) rather than rendering an empty vault.
- Never read or edit `.env.local`; never mutate applied migrations `0001..0006_*.sql`.

## Memory Index
- Framework, libraries, and Vercel/Supabase deployment topology: `mem:tech_stack`
- App, test, check, and Windows PowerShell commands: `mem:suggested_commands`
- Next.js 16 proxy, file validation, UI theme, and DB/security rules: `mem:conventions`
- Required verification sequence before completing a coding task: `mem:task_completion`
