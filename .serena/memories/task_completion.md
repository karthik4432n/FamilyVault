# Task Completion Checks

Run after code changes:
1. `npm run typecheck`
2. `npm run lint`
3. `npm run test`
4. `npm run build`

Additional verification:
- Verify affected pages with Playwright (`npm run test:e2e` or Playwright browser check).
- Run `npm run test:integration` when DB schema, RLS, triggers, or Storage policies change.
- Update `.agents/rules/project-memory.md` (<150 lines) and `.serena/memories/*` after structural changes.
