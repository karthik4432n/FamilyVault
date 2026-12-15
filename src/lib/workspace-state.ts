import "server-only";
import {
  getAccessibleFamilyMembers,
  requireAuthenticatedPageContext,
} from "@/lib/auth/session";
import {
  ALL_FAMILY_OWNER_OPTION,
  DOCUMENTS_PAGE_SIZE,
} from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/env";
import { getDocumentBadgeInfo } from "@/lib/format";
import {
  getPreviewWorkspaceState,
  resolvePreviewRole,
  type WorkspaceViewState,
} from "@/lib/preview-data";
import { createBatchPreviewSignedUrls } from "@/lib/storage/batch-signed-urls";
import type { DocumentRecord, DocumentWithOwner } from "@/types/database";

export interface WorkspaceViewOptions {
  includeDocuments?: boolean;
  includeMembers?: boolean;
  includeThumbnails?: boolean;
  thumbnailLimit?: number;
}

/**
 * Loads the current workspace state for server-rendered pages.
 * When Supabase credentials are not configured yet, returns the isolated
 * UI preview state. When configured, strictly requires an authenticated
 * Supabase session and parallelizes independent DB/storage queries.
 */
export async function getWorkspaceViewState(
  searchParams?: Record<string, string | string[] | undefined>,
  options: WorkspaceViewOptions = {}
): Promise<WorkspaceViewState> {
  if (!isSupabaseConfigured()) {
    const role = resolvePreviewRole(searchParams?.view);
    return getPreviewWorkspaceState(role);
  }

  const {
    includeDocuments = true,
    includeMembers = true,
    includeThumbnails = true,
    thumbnailLimit = DOCUMENTS_PAGE_SIZE,
  } = options;

  const { profile, family, supabase } = await requireAuthenticatedPageContext();

  const [familyMembers, documentsQueryResult] = await Promise.all([
    includeMembers
      ? getAccessibleFamilyMembers(profile, supabase)
      : Promise.resolve([profile]),
    includeDocuments
      ? supabase
          .from("documents")
          .select(
            "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
          )
          .eq("family_id", profile.family_id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as DocumentRecord[], error: null }),
  ]);

  if (documentsQueryResult.error || !documentsQueryResult.data) {
    throw new Error(
      "Couldn't load FamilyVault. Please check your connection and try again."
    );
  }

  const memberNameById = new Map<string, string>();
  for (const member of familyMembers) {
    memberNameById.set(member.id, member.full_name);
  }
  memberNameById.set(
    profile.id,
    profile.role === "family" ? "All Family" : profile.full_name
  );

  const documents: DocumentWithOwner[] = (
    documentsQueryResult.data as DocumentRecord[]
  ).map((doc) => ({
    ...doc,
    owner_name:
      memberNameById.get(doc.owner_profile_id) ??
      (doc.is_shared_with_family ? "All Family" : "Family Member"),
  }));

  const memberFilterParam =
    profile.role === "family" && typeof searchParams?.member === "string"
      ? searchParams.member
      : "all";

  const candidateDocsForThumbnails =
    memberFilterParam === ALL_FAMILY_OWNER_OPTION
      ? documents.filter((doc) => Boolean(doc.is_shared_with_family))
      : memberFilterParam !== "all" &&
          familyMembers.some((m) => m.id === memberFilterParam)
        ? documents.filter((doc) => doc.owner_profile_id === memberFilterParam)
        : documents;

  const initialThumbnailUrls =
    includeDocuments && includeThumbnails
      ? await createBatchPreviewSignedUrls(
          supabase,
          candidateDocsForThumbnails
            .slice(0, thumbnailLimit)
            .filter(
              (doc) =>
                getDocumentBadgeInfo(doc.mime_type, doc.original_filename)
                  .kind === "image"
            )
        )
      : {};

  return {
    isPreviewMode: false,
    family,
    profile,
    familyMembers,
    documents,
    initialThumbnailUrls,
  };
}
