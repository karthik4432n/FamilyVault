# Suggested Commands

## Project Scripts
- `npm run dev` / `npm run build` / `npm run start` — Next.js dev, production build, and start
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint`
- `npm run test` / `npm run test:watch` — Vitest unit/component tests
- `npm run test:integration` — Live Supabase RLS, trigger, and Storage integration tests
- `npm run test:e2e` — Playwright E2E (`tests/e2e/responsive-and-functional.mjs`)

## Windows PowerShell Notes
- Windows PowerShell 5.1: chain commands with `;` (not `&&`/`||`).
- Use `rg` for text search and PowerShell cmdlets (`Get-ChildItem`, `Select-String`) instead of POSIX `ls`/`grep` flags.
