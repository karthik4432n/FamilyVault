import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  ForbiddenError,
  listAuthorizedDocuments,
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
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import {
  buildAuthorizedUploadPlan,
  cleanupOrphanedStorageObject,
} from "@/lib/storage/upload-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { finalizeUploadSchema } from "@/lib/validation/documents";
import type { DocumentRecord, FileCategoryFilter } from "@/types/database";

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

    return NextResponse.json(
      { documents },
      { status: 200, headers: NO_STORE_HEADERS }
    );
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

    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json(
        {
          error:
            "File uploads must go directly to Supabase Storage via /api/documents/upload-url.",
        },
        { status: 415, headers: NO_STORE_HEADERS }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Invalid upload confirmation payload.");
    }

    const parsed = finalizeUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Unable to confirm document upload."
      );
    }

    const plan = await buildAuthorizedUploadPlan({
      supabase,
      actor: profile,
      filename: parsed.data.originalFilename,
      mimeType: parsed.data.mimeType,
      fileSize: parsed.data.fileSize,
      displayName: parsed.data.displayName,
      requestedOwnerProfileId: parsed.data.ownerProfileId,
      shareWithFamily: parsed.data.shareWithFamily,
      documentId: parsed.data.documentId,
    });

    if (parsed.data.storagePath !== plan.storagePath) {
      throw new ForbiddenError("Invalid document storage path.");
    }

    // Verify the object exists in Supabase Storage before inserting DB metadata.
    const { data: objectInfo, error: infoError } = await supabase.storage
      .from(STORAGE_BUCKET_NAME)
      .info(plan.storagePath);

    if (infoError || !objectInfo) {
      return NextResponse.json(
        {
          error:
            "Uploaded file could not be verified in storage. Please try again.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const actualSize =
      typeof objectInfo.size === "number" ? objectInfo.size : plan.fileSize;

    if (!Number.isFinite(actualSize) || actualSize <= 0) {
      await cleanupOrphanedStorageObject(
        supabase,
        profile.role,
        plan.storagePath
      );
      throw new ValidationError("The selected file appears to be empty.");
    }

    if (actualSize > MAX_FILE_SIZE_BYTES) {
      await cleanupOrphanedStorageObject(
        supabase,
        profile.role,
        plan.storagePath
      );
      throw new ValidationError(
        `File is too large. Maximum allowed size is ${MAX_FILE_SIZE_LABEL}.`
      );
    }

    // Persist metadata row under authenticated user's PostgreSQL RLS policies.
    const { data: insertedDoc, error: insertError } = await supabase
      .from("documents")
      .insert({
        id: plan.documentId,
        family_id: profile.family_id,
        owner_profile_id: plan.ownerProfileId,
        uploaded_by: profile.id,
        original_filename: plan.originalFilename,
        display_name: plan.displayName,
        storage_path: plan.storagePath,
        mime_type: plan.canonicalMimeType,
        file_size: actualSize,
        is_shared_with_family: plan.isSharedWithFamily,
      })
      .select(
        "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
      )
      .single<DocumentRecord>();

    if (insertError || !insertedDoc) {
      await cleanupOrphanedStorageObject(
        supabase,
        profile.role,
        plan.storagePath
      );
      return NextResponse.json(
        { error: "Unable to save your document. Please try again." },
        { status: 500, headers: NO_STORE_HEADERS }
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
          owner_name: plan.ownerName,
        },
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
