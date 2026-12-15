import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ForbiddenError,
  hasValidStoragePathScope,
  resolveAuthorizedUploadOwner,
  ValidationError,
} from "@/lib/auth/permissions";
import { STORAGE_BUCKET_NAME } from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  buildDocumentStoragePath,
  resolveDisplayName,
  sanitizeOriginalFilename,
  validateUploadFile,
} from "@/lib/validation/documents";
import type { ProfileRecord, UserRole } from "@/types/database";

export interface AuthorizedUploadPlan {
  documentId: string;
  storagePath: string;
  ownerProfileId: string;
  ownerName: string;
  isSharedWithFamily: boolean;
  originalFilename: string;
  displayName: string;
  canonicalMimeType: string;
  fileSize: number;
}

/**
 * Validates file metadata, resolves role-scoped ownership/visibility, and builds
 * a collision-free scoped storage path for both signed upload preparation and finalization.
 */
export async function buildAuthorizedUploadPlan(params: {
  supabase: SupabaseClient;
  actor: ProfileRecord;
  filename: string;
  mimeType: string;
  fileSize: number;
  displayName?: string;
  requestedOwnerProfileId?: string;
  shareWithFamily?: boolean;
  documentId?: string;
}): Promise<AuthorizedUploadPlan> {
  const originalFilename = sanitizeOriginalFilename(params.filename);
  const fileValidation = validateUploadFile({
    filename: originalFilename,
    mimeType: params.mimeType ?? "",
    size: params.fileSize,
  });

  if (
    !fileValidation.valid ||
    !fileValidation.canonicalMimeType ||
    !fileValidation.extension
  ) {
    throw new ValidationError(
      fileValidation.error ?? "Unable to validate the selected file."
    );
  }

  const { ownerProfileId, ownerName, isSharedWithFamily } =
    await resolveAuthorizedUploadOwner({
      supabase: params.supabase,
      actor: params.actor,
      requestedOwnerProfileId: params.requestedOwnerProfileId,
      shareWithFamily: Boolean(params.shareWithFamily),
    });

  const documentId = params.documentId ?? crypto.randomUUID();
  const storagePath = buildDocumentStoragePath({
    familyId: params.actor.family_id,
    ownerProfileId,
    documentId,
    originalFilename,
  });

  if (
    !hasValidStoragePathScope(
      {
        id: documentId,
        family_id: params.actor.family_id,
        owner_profile_id: ownerProfileId,
        storage_path: storagePath,
      },
      params.actor.family_id
    )
  ) {
    throw new ForbiddenError("Invalid document storage scope.");
  }

  const displayName = resolveDisplayName(params.displayName, originalFilename);

  return {
    documentId,
    storagePath,
    ownerProfileId,
    ownerName,
    isSharedWithFamily,
    originalFilename,
    displayName,
    canonicalMimeType: fileValidation.canonicalMimeType,
    fileSize: params.fileSize,
  };
}

/**
 * Removes an orphaned storage object after a failed upload/insert without ever
 * masking the primary error response.
 */
export async function cleanupOrphanedStorageObject(
  supabase: SupabaseClient,
  actorRole: UserRole,
  storagePath: string
): Promise<void> {
  try {
    if (actorRole === "individual") {
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET_NAME)
        .remove([storagePath]);
      if (!error) return;
    }

    // Common family accounts intentionally lack Storage DELETE RLS permission,
    // so rollback of an uncommitted failed upload runs server-side only.
    const admin = createSupabaseAdminClient();
    await admin.storage.from(STORAGE_BUCKET_NAME).remove([storagePath]);
  } catch {
    // Best-effort cleanup; never mask the primary error response.
  }
}
