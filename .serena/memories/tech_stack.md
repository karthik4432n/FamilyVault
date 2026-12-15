# Tech Stack & Deployment

- **Framework**: Next.js `16.4.6` (App Router, `src/proxy.ts`), React `19.3.0`, TypeScript `^5`
- **UI**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `shadcn` (`^4.23.1`), `@base-ui/react`, `lucide-react`, `next-themes`, `sonner`, `tw-animate-css`
- **Backend / Storage**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`) — Postgres + RLS, Email/Password Auth, private bucket `family-documents`
- **Validation / Safety**: `zod` `^4.6.7`, `server-only`
- **Testing / Lint**: Vitest `^5.1.2`, Testing Library, `jsdom`, `playwright-core`, ESLint `^9` (`eslint-config-next`)
- **Deployment**: Vercel + Supabase (`ap-southeast-2` Sydney); `vercel.json` sets `maxDuration: 30` and pins functions to `syd1`.
- **Env vars**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only).
