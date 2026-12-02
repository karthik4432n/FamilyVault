import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ForbiddenError,
  hasValidStoragePathScope,
  listAuthorizedDocuments,
  resolveAuthorizedUploadOwner,
  toApiErrorResponse,
  ValidationError,
} from "@/lib/auth/permissions";
import { requireAuthenticatedApiContext } from "@/lib/auth/session";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  STORAGE_BUCKET_NAME,
} from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/env";
import { validateFileSignature } from "@/lib/security/file-signature";
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import {
  buildDocumentStoragePath,
  resolveDisplayName,
  sanitizeOriginalFilename,
  validateUploadFile,
} from "@/lib/validation/documents";
import type {
  DocumentRecord,
  FileCategoryFilter,
  UserRole,
} from "@/types/database";

async function cleanupOrphanedStorageObject(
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
    // so rollback of a failed upload's orphaned object runs server-side only.
    const admin = createSupabaseAdminClient();
    await admin.storage.from(STORAGE_BUCKET_NAME).remove([storagePath]);
  } catch {
    // Best-effort cleanup; never mask the primary upload error response.
  }
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  try {
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());
    const url = new URL(request.url);

    const query = url.searchParams.get("query") ?? "";
    const fileType = (url.searchParams.get("fileType") ??
      "all") as FileCategoryFilter;
    const ownerProfileId = url.searchParams.get("ownerProfileId") ?? undefined;

    const documents = await listAuthorizedDocuments({
      supabase,
      actor: profile,
      query,
      fileType,
      ownerProfileId,
    });

    return NextResponse.json({ documents }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    assertSameOrigin(request);
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ValidationError("Please choose a valid file to upload.");
    }

    const rawFile = formData.get("file");
    if (
      !rawFile ||
      typeof rawFile !== "object" ||
      typeof (rawFile as File).arrayBuffer !== "function" ||
      typeof (rawFile as File).name !== "string"
    ) {
      throw new ValidationError("Please choose a file from your device.");
    }

    const uploadedFile = rawFile as File;
    const originalFilename = sanitizeOriginalFilename(uploadedFile.name);
    const fileValidation = validateUploadFile({
      filename: originalFilename,
      mimeType: uploadedFile.type ?? "",
      size: uploadedFile.size,
    });

    if (!fileValidation.valid || !fileValidation.canonicalMimeType || !fileValidation.extension) {
      throw new ValidationError(
        fileValidation.error ?? "Unable to validate the selected file."
      );
    }

    // Read exact untouched file bytes; never compress, resize, or transform.
    const rawBytes = new Uint8Array(await uploadedFile.arrayBuffer());
    if (rawBytes.byteLength <= 0) {
      throw new ValidationError("The selected file appears to be empty.");
    }
    if (rawBytes.byteLength > MAX_FILE_SIZE_BYTES) {
      throw new ValidationError(
        `File is too large. Maximum allowed size is ${MAX_FILE_SIZE_LABEL}.`
      );
    }

    const signatureCheck = validateFileSignature(
      rawBytes,
      fileValidation.extension
    );
    if (!signatureCheck.valid) {
      throw new ValidationError(
        signatureCheck.error ??
          "The file content does not match its extension. Please upload a valid document."
      );
    }

    const rawOwnerId = formData.get("ownerProfileId");
    const requestedOwnerProfileId =
      typeof rawOwnerId === "string" ? rawOwnerId : undefined;
    const rawShareWithFamily = formData.get("shareWithFamily");
    const shareWithFamily =
      typeof rawShareWithFamily === "string" &&
      rawShareWithFamily.toLowerCase() === "true";

    const { ownerProfileId, ownerName, isSharedWithFamily } =
      await resolveAuthorizedUploadOwner({
        supabase,
        actor: profile,
        requestedOwnerProfileId,
        shareWithFamily,
      });

    const rawDisplayName = formData.get("displayName");
    const displayName = resolveDisplayName(
      typeof rawDisplayName === "string" ? rawDisplayName : undefined,
      originalFilename
    );

    const documentId = crypto.randomUUID();
    const storagePath = buildDocumentStoragePath({
      familyId: profile.family_id,
      ownerProfileId,
      documentId,
      originalFilename,
    });

    if (
      !hasValidStoragePathScope(
        {
          id: documentId,
          family_id: profile.family_id,
          owner_profile_id: ownerProfileId,
          storage_path: storagePath,
        },
        profile.family_id
      )
    ) {
      throw new ForbiddenError("Invalid document storage scope.");
    }

    // Step 1: Upload raw bytes using authenticated user's JWT & Storage RLS policies
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(storagePath, rawBytes, {
        contentType: fileValidation.canonicalMimeType,
        upsert: false,
      });

    if (storageError) {
      return NextResponse.json(
        { error: "Unable to upload. Please try again." },
        { status: 502 }
      );
    }

    // Step 2: Persist metadata record under authenticated user's PostgreSQL RLS policies
    const { data: insertedDoc, error: insertError } = await supabase
      .from("documents")
      .insert({
        id: documentId,
        family_id: profile.family_id,
        owner_profile_id: ownerProfileId,
        uploaded_by: profile.id,
        original_filename: originalFilename,
        display_name: displayName,
        storage_path: storagePath,
        mime_type: fileValidation.canonicalMimeType,
        file_size: rawBytes.byteLength,
        is_shared_with_family: isSharedWithFamily,
      })
      .select(
        "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
      )
      .single<DocumentRecord>();

    if (insertError || !insertedDoc) {
      await cleanupOrphanedStorageObject(supabase, profile.role, storagePath);
      return NextResponse.json(
        { error: "Unable to save your document. Please try again." },
        { status: 500 }
      );
    }

    try {
      revalidatePath("/");
      revalidatePath("/documents");
    } catch {
      // Ignore outside Next.js request lifecycle (e.g., unit tests)
    }

    return NextResponse.json(
      {
        document: {
          ...insertedDoc,
          owner_name: ownerName,
        },
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
