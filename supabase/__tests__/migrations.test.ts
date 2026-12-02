import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration1Path = path.resolve(
  process.cwd(),
  "supabase/migrations/0001_initial_schema.sql"
);
const migration2Path = path.resolve(
  process.cwd(),
  "supabase/migrations/0002_rls_and_storage_policies.sql"
);
const migration3Path = path.resolve(
  process.cwd(),
  "supabase/migrations/0003_permission_hardening.sql"
);
const migration4Path = path.resolve(
  process.cwd(),
  "supabase/migrations/0004_service_role_grants.sql"
);
const migration5Path = path.resolve(
  process.cwd(),
  "supabase/migrations/0005_shared_family_documents.sql"
);

describe("Supabase SQL migrations security & schema invariants", () => {
  const schemaSql = fs.readFileSync(migration1Path, "utf8");
  const rlsSql = fs.readFileSync(migration2Path, "utf8");
  const hardeningSql = fs.readFileSync(migration3Path, "utf8");
  const serviceGrantsSql = fs.readFileSync(migration4Path, "utf8");
  const sharedDocsSql = fs.readFileSync(migration5Path, "utf8");

  it("defines required tables and roles constraint", () => {
    expect(schemaSql).toContain("CREATE TABLE IF NOT EXISTS public.families");
    expect(schemaSql).toContain("CREATE TABLE IF NOT EXISTS public.profiles");
    expect(schemaSql).toContain("CREATE TABLE IF NOT EXISTS public.documents");
    expect(schemaSql).toContain("role IN ('individual', 'family')");
  });

  it("enforces immutable original file metadata and ownership on updates", () => {
    expect(schemaSql).toContain("enforce_document_integrity");
    expect(schemaSql).toContain("NEW.original_filename IS DISTINCT FROM OLD.original_filename");
    expect(schemaSql).toContain("NEW.mime_type IS DISTINCT FROM OLD.mime_type");
    expect(schemaSql).toContain("NEW.file_size IS DISTINCT FROM OLD.file_size");
  });

  it("enables RLS on all public tables and keeps helper functions in private schema", () => {
    expect(rlsSql).toContain("ALTER TABLE public.families ENABLE ROW LEVEL SECURITY");
    expect(rlsSql).toContain("ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY");
    expect(rlsSql).toContain("ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY");
    expect(rlsSql).toContain("CREATE SCHEMA IF NOT EXISTS private");
  });

  it("creates a private storage bucket and denies DELETE to family role at both DB and Storage levels", () => {
    expect(rlsSql).toContain("'family-documents'");
    expect(rlsSql).toContain("false,"); // private bucket
    expect(rlsSql).toContain("documents_delete_individual_only");
    expect(rlsSql).toContain("block_family_account_delete");
    expect(rlsSql).toContain("storage_family_docs_delete_individual_only");
    expect(rlsSql).toContain("private.current_profile_role() = 'individual'");
  });

  it("prevents users from modifying their own role or family_id and hardens table privileges", () => {
    expect(hardeningSql).toContain(
      "REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated"
    );
    expect(hardeningSql).toContain(
      "REVOKE INSERT, UPDATE, DELETE ON public.families FROM authenticated"
    );
    expect(hardeningSql).toContain("enforce_profile_immutability");
    expect(hardeningSql).toContain("NEW.role IS DISTINCT FROM OLD.role");
    expect(hardeningSql).toContain(
      "NEW.family_id IS DISTINCT FROM OLD.family_id"
    );
    expect(hardeningSql).toContain("private.current_family_id() IS NOT NULL");
    expect(serviceGrantsSql).toContain("TO service_role");
    expect(sharedDocsSql).toContain("is_shared_with_family");
    expect(sharedDocsSql).toContain("private.is_shared_document_object");
  });
});
