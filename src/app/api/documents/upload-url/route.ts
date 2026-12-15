import { NextResponse } from "next/server";
import {
  ForbiddenError,
  hasValidStoragePathScope,
  toApiErrorResponse,
  ValidationError,
} from "@/lib/auth/permissions";
import { requireAuthenticatedApiContext } from "@/lib/auth/session";
import { STORAGE_BUCKET_NAME } from "@/lib/constants";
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
import {
  cleanupUploadSchema,
  prepareUploadSchema,
} from "@/lib/validation/documents";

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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Invalid upload preparation payload.");
    }

    const parsed = prepareUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Please choose a valid file to upload."
      );
    }

    const plan = await buildAuthorizedUploadPlan({
      supabase,
      actor: profile,
      filename: parsed.data.filename,
      mimeType: parsed.data.mimeType,
      fileSize: parsed.data.fileSize,
      displayName: parsed.data.displayName,
      requestedOwnerProfileId: parsed.data.ownerProfileId,
      shareWithFamily: parsed.data.shareWithFamily,
    });

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET_NAME)
      .createSignedUploadUrl(plan.storagePath);

    if (error || !data?.token || !data?.signedUrl) {
      return NextResponse.json(
        { error: "Unable to prepare upload. Please try again." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        documentId: plan.documentId,
        storagePath: plan.storagePath,
        token: data.token,
        signedUrl: data.signedUrl,
        ownerProfileId: plan.ownerProfileId,
        ownerName: plan.ownerName,
        isSharedWithFamily: plan.isSharedWithFamily,
        originalFilename: plan.originalFilename,
        displayName: plan.displayName,
        mimeType: plan.canonicalMimeType,
        fileSize: plan.fileSize,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Invalid cleanup payload.");
    }

    const parsed = cleanupUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid cleanup payload.");
    }

    const segments = parsed.data.storagePath.split("/");
    if (segments.length !== 4) {
      throw new ForbiddenError("Invalid document storage scope.");
    }

    const [pathFamilyId, pathOwnerId, pathDocId] = segments;
    if (parsed.data.documentId && parsed.data.documentId !== pathDocId) {
      throw new ForbiddenError("Document identifier mismatch.");
    }

    if (profile.role === "individual" && pathOwnerId !== profile.id) {
      throw new ForbiddenError(
        "Individual accounts cannot clean up another member's files."
      );
    }

    if (
      !hasValidStoragePathScope(
        {
          id: pathDocId,
          family_id: pathFamilyId,
          owner_profile_id: pathOwnerId,
          storage_path: parsed.data.storagePath,
        },
        profile.family_id
      )
    ) {
      throw new ForbiddenError("Invalid document storage scope.");
    }

    const { data: committedDoc } = await supabase
      .from("documents")
      .select("id")
      .eq("family_id", profile.family_id)
      .eq("storage_path", parsed.data.storagePath)
      .maybeSingle<{ id: string }>();

    if (committedDoc) {
      return NextResponse.json(
        { error: "Committed documents cannot be removed via upload cleanup." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    await cleanupOrphanedStorageObject(
      supabase,
      profile.role,
      parsed.data.storagePath
    );

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
