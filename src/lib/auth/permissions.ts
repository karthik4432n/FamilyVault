import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getAccessibleFamilyMembers,
  UnauthorizedError,
} from "@/lib/auth/session";
import { ALL_FAMILY_OWNER_OPTION } from "@/lib/constants";
import {
  canDeleteDocument,
  canRenameDocument,
  canUploadForOwner,
  canViewDocument,
  documentFilterSchema,
  matchesFileCategory,
  pgUuidSchema,
} from "@/lib/validation/documents";
import type {
  DocumentRecord,
  DocumentWithOwner,
  FileCategoryFilter,
  ProfileRecord,
} from "@/types/database";

const uuidSchema = pgUuidSchema;

export type DocumentAction = "view" | "download" | "preview" | "rename" | "delete";

export class ForbiddenError extends Error {
  readonly statusCode = 403;

  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends Error {
  readonly statusCode = 404;

  constructor(message = "Document not found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ValidationError extends Error {
  readonly statusCode = 400;

  constructor(message = "Invalid request parameters.") {
    super(message);
    this.name = "ValidationError";
  }
}

export function toApiErrorResponse(error: unknown): NextResponse {
  if (
    error instanceof UnauthorizedError ||
    error instanceof ForbiddenError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode }
    );
  }

  return NextResponse.json(
    { error: "Unable to process request. Please try again." },
    { status: 500 }
  );
}

/**
 * Verifies a document's storage_path strictly matches its family/owner/document scope.
 */
export function hasValidStoragePathScope(
  doc: Pick<DocumentRecord, "id" | "family_id" | "owner_profile_id" | "storage_path">,
  expectedFamilyId: string
): boolean {
  if (doc.family_id !== expectedFamilyId) {
    return false;
  }
  const expectedPrefix = `${expectedFamilyId}/${doc.owner_profile_id}/${doc.id}/`;
  return doc.storage_path.startsWith(expectedPrefix);
}

/**
 * Server-side upload ownership validation.
 * Never trusts client-supplied owner_profile_id without checking actor role and family membership.
 */
export async function resolveAuthorizedUploadOwner(params: {
  supabase: SupabaseClient;
  actor: ProfileRecord;
  requestedOwnerProfileId?: string | null;
  shareWithFamily?: boolean;
}): Promise<{
  ownerProfileId: string;
  ownerName: string;
  isSharedWithFamily: boolean;
}> {
  const { supabase, actor, requestedOwnerProfileId, shareWithFamily } = params;
  const trimmedRequested = requestedOwnerProfileId?.trim() || "";

  if (actor.role === "individual") {
    if (trimmedRequested && trimmedRequested !== actor.id) {
      throw new ForbiddenError(
        "Individual accounts can only upload documents to their own profile."
      );
    }
    return {
      ownerProfileId: actor.id,
      ownerName: actor.full_name,
      isSharedWithFamily: Boolean(shareWithFamily),
    };
  }

  // Common family account must select "all_family" or an individual member inside the same family
  if (!trimmedRequested) {
    throw new ValidationError(
      "Please select which family member this document belongs to."
    );
  }

  if (
    trimmedRequested === ALL_FAMILY_OWNER_OPTION ||
    trimmedRequested === actor.id
  ) {
    return {
      ownerProfileId: actor.id,
      ownerName: "All Family",
      isSharedWithFamily: true,
    };
  }

  const parsedUuid = uuidSchema.safeParse(trimmedRequested);
  if (!parsedUuid.success) {
    throw new ValidationError("Invalid family member selected.");
  }

  const { data: targetProfile, error } = await supabase
    .from("profiles")
    .select("id, auth_user_id, family_id, full_name, role, created_at")
    .eq("id", parsedUuid.data)
    .eq("family_id", actor.family_id)
    .eq("role", "individual")
    .maybeSingle<ProfileRecord>();

  if (error || !targetProfile || !canUploadForOwner(actor, targetProfile)) {
    throw new ForbiddenError(
      "Selected family member does not belong to your family."
    );
  }

  return {
    ownerProfileId: targetProfile.id,
    ownerName: targetProfile.full_name,
    isSharedWithFamily: Boolean(shareWithFamily),
  };
}

/**
 * Enforces server-side document authorization on top of PostgreSQL RLS.
 */
export async function authorizeDocumentAction(params: {
  supabase: SupabaseClient;
  actor: ProfileRecord;
  documentId: string;
  action: DocumentAction;
}): Promise<DocumentRecord> {
  const { supabase, actor, documentId, action } = params;

  const parsedId = uuidSchema.safeParse(documentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID.");
  }

  // Hard application-level guard before touching DB or storage
  if (action === "delete" && actor.role !== "individual") {
    throw new ForbiddenError(
      "Common family accounts cannot delete documents."
    );
  }

  const { data: doc, error } = await supabase
    .from("documents")
    .select(
      "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
    )
    .eq("id", parsedId.data)
    .eq("family_id", actor.family_id)
    .maybeSingle<DocumentRecord>();

  if (error || !doc) {
    throw new NotFoundError("Document not found.");
  }

  if (!hasValidStoragePathScope(doc, actor.family_id)) {
    throw new ForbiddenError("Document storage scope validation failed.");
  }

  const permitted =
    action === "delete"
      ? canDeleteDocument(actor, doc)
      : action === "rename"
        ? canRenameDocument(actor, doc)
        : canViewDocument(actor, doc);

  if (!permitted) {
    throw new ForbiddenError(
      "You do not have permission to access this document."
    );
  }

  return doc;
}

/**
 * Lists documents strictly scoped to the actor's role and family.
 */
export async function listAuthorizedDocuments(params: {
  supabase: SupabaseClient;
  actor: ProfileRecord;
  query?: string;
  fileType?: FileCategoryFilter;
  ownerProfileId?: string;
}): Promise<DocumentWithOwner[]> {
  const { supabase, actor } = params;

  const parsedFilter = documentFilterSchema.safeParse({
    query: params.query ?? "",
    fileType: params.fileType ?? "all",
    ownerProfileId: params.ownerProfileId || undefined,
  });

  if (!parsedFilter.success) {
    throw new ValidationError("Invalid document search or filter parameters.");
  }

  const { query, fileType, ownerProfileId } = parsedFilter.data;

  if (
    actor.role === "individual" &&
    ownerProfileId &&
    ownerProfileId !== actor.id
  ) {
    throw new ForbiddenError(
      "Individual accounts can only view their own documents."
    );
  }

  let dbQuery = supabase
    .from("documents")
    .select(
      "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
    )
    .eq("family_id", actor.family_id);

  if (actor.role === "family" && ownerProfileId) {
    if (ownerProfileId === ALL_FAMILY_OWNER_OPTION) {
      dbQuery = dbQuery.eq("is_shared_with_family", true);
    } else {
      dbQuery = dbQuery.eq("owner_profile_id", ownerProfileId);
    }
  }

  const orderedQuery = dbQuery.order("created_at", { ascending: false });

  const [accessibleMembers, { data: rows, error }] = await Promise.all([
    getAccessibleFamilyMembers(actor, supabase),
    orderedQuery,
  ]);

  const memberNameById = new Map<string, string>();
  for (const member of accessibleMembers) {
    memberNameById.set(member.id, member.full_name);
  }
  memberNameById.set(
    actor.id,
    actor.role === "family" ? "All Family" : actor.full_name
  );

  if (
    actor.role === "family" &&
    ownerProfileId &&
    ownerProfileId !== ALL_FAMILY_OWNER_OPTION &&
    !memberNameById.has(ownerProfileId)
  ) {
    throw new ForbiddenError(
      "Selected family member does not belong to your family."
    );
  }

  if (error) {
    throw new Error("Failed to load documents.");
  }

  const q = query.toLowerCase();

  return ((rows ?? []) as DocumentRecord[])
    .filter((doc) => canViewDocument(actor, doc))
    .map((doc) => ({
      ...doc,
      owner_name:
        memberNameById.get(doc.owner_profile_id) ??
        (doc.is_shared_with_family ? "All Family" : "Family Member"),
    }))
    .filter((doc) => {
      if (!matchesFileCategory(doc.mime_type, doc.original_filename, fileType)) {
        return false;
      }
      if (!q) return true;
      return (
        doc.display_name.toLowerCase().includes(q) ||
        doc.original_filename.toLowerCase().includes(q) ||
        (actor.role === "family" && doc.owner_name.toLowerCase().includes(q)) ||
        (Boolean(doc.is_shared_with_family) && "all family".includes(q))
      );
    });
}
