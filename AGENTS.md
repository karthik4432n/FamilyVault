<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Workflow rules

- Activate this project in Serena first, read its memories, and use Serena symbol tools for small changes instead of reading whole files.
- Read .agents/rules/project-memory.md before code changes; do not scan the whole repo.
- For a small change, open only the relevant files named in the memory map; search with rg instead of reading many files.
- After a structural change, update the memory file in the same commit; keep it under 150 lines.
- Use Context7 for latest docs if needed.
- Check Supabase schema before DB changes and ask before any write.
- After changes, run typecheck, lint, test, and build, then verify the affected page with Playwright.
- Never read or edit `.env.local`.
