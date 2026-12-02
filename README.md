# FamilyVault

**Your Family's Documents, Always Within Reach.**

FamilyVault is a private, minimalist cloud locker built with Next.js, TypeScript, Tailwind CSS, `shadcn/ui`, and Supabase.

## Key Capabilities

- **Individual Accounts**: Each family member uploads, searches, previews, downloads, renames, and deletes only their own documents.
- **Common Family Account**: Shared family login can view, search, upload for any family member, preview, download, and rename any family document — and is strictly blocked from deleting documents at the API, database RLS, trigger, and storage policy levels.
- **Original File Preservation**: Supported formats (`PDF`, `JPG`, `JPEG`, `PNG`, `DOC`, `DOCX`, `XLS`, `XLSX`) are validated by extension, MIME type, and file content signature, then stored and downloaded byte-for-byte without compression or modification.
- **Private Storage & Auto-Renewing Signed URLs**: All files live in a private Supabase Storage bucket (`family-documents`) and are served through short-lived (`60s`) signed URLs with automatic client renewal.

## Getting Started

1. Follow [`docs/SUPABASE_SETUP.md`](./docs/SUPABASE_SETUP.md) to configure Supabase, run migrations `0001`–`0005`, and create `.env.local` from `.env.local.example`.
2. Review [`docs/PRODUCTION_CHECKLIST.md`](./docs/PRODUCTION_CHECKLIST.md) before deploying to Vercel.
3. Install dependencies and start the development server:

```bash
npm install
npm run dev
```

## Verification Commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
npm run test:integration
```
