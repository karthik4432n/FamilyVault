# Conventions & Guardrails

- **Next.js `16.4.6`**: Uses `src/proxy.ts` instead of `middleware.ts`; verify breaking APIs in `node_modules/next/dist/docs/` or Context7 before editing.
- **Managed block**: Leave `AGENTS.md` `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` intact (`next dev` regenerates it).
- **File uploads**: Allow only `PDF`, `JPG`, `JPEG`, `PNG`, `DOC`, `DOCX`, `XLS`, `XLSX`; validate extension, MIME, and magic bytes (`src/lib/security/file-signature.ts`); store unmodified (no compression).
- **UI / Theme**: Minimalist dark/light locker (`next-themes`); dark theme uses `#242424` neutral charcoal with near-black cards (no blue/navy tint); image previews match file aspect ratio.
- **Database**: Check Supabase schema before DB changes and ask before any write; add new migrations rather than modifying `0001..0005_*.sql` or weakening `DELETE`/RLS/trigger guards.
- **Secrets**: Never read, edit, or commit `.env.local`.
