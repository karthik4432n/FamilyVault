import "server-only";
import {
  getAccessibleFamilyMembers,
  requireAuthenticatedPageContext,
} from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import {
  getPreviewWorkspaceState,
  resolvePreviewRole,
  type WorkspaceViewState,
} from "@/lib/preview-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { DocumentRecord, DocumentWithOwner } from "@/types/database";

/**
 * Loads the current workspace state for server-rendered pages.
 * When Supabase credentials are not configured yet, returns the isolated
 * UI preview state. When configured, strictly requires an authenticated
 * Supabase session and loads RLS-scoped family data.
 */
export async function getWorkspaceViewState(
  searchParams?: Record<string, string | string[] | undefined>
): Promise<WorkspaceViewState> {
  if (!isSupabaseConfigured()) {
    const role = resolvePreviewRole(searchParams?.view);
    return getPreviewWorkspaceState(role);
  }

  const { profile, family } = await requireAuthenticatedPageContext();
  const familyMembers = await getAccessibleFamilyMembers(profile);

  const memberNameById = new Map<string, string>();
  for (const member of familyMembers) {
    memberNameById.set(member.id, member.full_name);
  }
  memberNameById.set(
    profile.id,
    profile.role === "family" ? "All Family" : profile.full_name
  );

  const supabase = await createSupabaseServerClient();
  const { data: rows } = await supabase
    .from("documents")
    .select(
      "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
    )
    .eq("family_id", profile.family_id)
    .order("created_at", { ascending: false });

  const documents: DocumentWithOwner[] = ((rows ?? []) as DocumentRecord[]).map(
    (doc) => ({
      ...doc,
      owner_name:
        memberNameById.get(doc.owner_profile_id) ??
        (doc.is_shared_with_family ? "All Family" : "Family Member"),
    })
  );

  return {
    isPreviewMode: false,
    family,
    profile,
    familyMembers,
    documents,
  };
}
