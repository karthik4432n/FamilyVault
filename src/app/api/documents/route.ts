import type { SupabaseClient } from "@supabase/supabase-js";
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
import { validateFileSignature } from "@/lib/security/file-signature";
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import {
  buildAuthorizedUploadPlan,
  cleanupOrphanedStorageObject,
} from "@/lib/storage/upload-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  finalizeUploadSchema,
  getFileExtension,
  isSupportedExtension,
} from "@/lib/validation/documents";
import type { DocumentRecord, FileCategoryFilter } from "@/types/database";

const HEADER_SIGNATURE_READ_BYTES = 1024;

/**
 * Fetches at most the first `maxBytes` of an uploaded object using an HTTP Range
 * request and aborts the stream early so oversized files are never buffered.
 */
async function readStorageHeaderBytes(
  signedUrl: string,
  maxBytes: number = HEADER_SIGNATURE_READ_BYTES
): Promise<Uint8Array | null> {
  const controller = new AbortController();
  try {
    const response = await fetch(signedUrl, {
      headers: { Range: `bytes=0-${maxBytes - 1}` },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    if (!response.body) {
      const buffer = await response.arrayBuffer();
      return new Uint8Array(buffer).subarray(0, maxBytes);
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalRead = 0;

    while (totalRead < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) {
        break;
      }
      const remaining = maxBytes - totalRead;
      const slice =
        value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      totalRead += slice.byteLength;
    }

    await reader.cancel().catch(() => undefined);

    const header = new Uint8Array(totalRead);
    let offset = 0;
    for (const chunk of chunks) {
      header.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return header;
  } catch {
    return null;
  } finally {
    controller.abort();
  }
}

async function checkCommittedDocumentStatus(
  supabase: SupabaseClient,
  familyId: string,
  documentId: string
): Promise<NextResponse | null> {
  const { data: committedDoc, error: committedDocError } = await supabase
    .from("documents")
    .select("id")
    .eq("family_id", familyId)
    .eq("id", documentId)
    .maybeSingle<{ id: string }>();

  if (committedDocError) {
    return NextResponse.json(
      { error: "Unable to verify upload status. Please try again." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }

  if (committedDoc) {
    return NextResponse.json(
      { error: "This document has already been uploaded." },
      { status: 409, headers: NO_STORE_HEADERS }
    );
  }

  return null;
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

    // Never touch or clean up Storage if this document row already exists.
    const initialCommittedResponse = await checkCommittedDocumentStatus(
      supabase,
      profile.family_id,
      plan.documentId
    );
    if (initialCommittedResponse) {
      return initialCommittedResponse;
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

    const rejectWithOrphanCleanup = async (
      message: string
    ): Promise<NextResponse> => {
      // Re-check immediately before Storage deletion to guard against concurrent commits.
      const latestCommittedResponse = await checkCommittedDocumentStatus(
        supabase,
        profile.family_id,
        plan.documentId
      );
      if (latestCommittedResponse) {
        return latestCommittedResponse;
      }

      await cleanupOrphanedStorageObject(
        supabase,
        profile.role,
        plan.storagePath
      );
      throw new ValidationError(message);
    };

    if (
      typeof objectInfo.size !== "number" ||
      !Number.isFinite(objectInfo.size) ||
      objectInfo.size <= 0
    ) {
      return await rejectWithOrphanCleanup(
        "Uploaded file size could not be verified."
      );
    }

    const actualSize = objectInfo.size;

    if (actualSize > MAX_FILE_SIZE_BYTES) {
      return await rejectWithOrphanCleanup(
        `File is too large. Maximum allowed size is ${MAX_FILE_SIZE_LABEL}.`
      );
    }

    if (actualSize !== plan.fileSize) {
      return await rejectWithOrphanCleanup(
        "Uploaded file size does not match the prepared upload."
      );
    }

    const actualContentType =
      typeof objectInfo.contentType === "string"
        ? (objectInfo.contentType.split(";")[0]?.trim().toLowerCase() ?? "")
        : "";

    if (!actualContentType || actualContentType !== plan.canonicalMimeType) {
      return await rejectWithOrphanCleanup(
        "Uploaded file type does not match the expected document format."
      );
    }

    const { data: signedReadData, error: signedReadError } =
      await supabase.storage
        .from(STORAGE_BUCKET_NAME)
        .createSignedUrl(plan.storagePath, 60);

    if (signedReadError || !signedReadData?.signedUrl) {
      return await rejectWithOrphanCleanup(
        "Uploaded file contents could not be verified. Please try again."
      );
    }

    const headerBytes = await readStorageHeaderBytes(
      signedReadData.signedUrl,
      HEADER_SIGNATURE_READ_BYTES
    );

    if (!headerBytes || headerBytes.byteLength === 0) {
      return await rejectWithOrphanCleanup(
        "Uploaded file contents could not be verified. Please try again."
      );
    }

    const extension = getFileExtension(plan.originalFilename);
    if (!isSupportedExtension(extension)) {
      return await rejectWithOrphanCleanup("Unsupported document format.");
    }

    const signatureResult = validateFileSignature(headerBytes, extension);
    if (!signatureResult.valid) {
      return await rejectWithOrphanCleanup(
        signatureResult.error ??
          "The file content does not match its format. Please upload a valid document."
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

    if (insertError?.code === "23505") {
      return NextResponse.json(
        { error: "This document has already been uploaded." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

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
