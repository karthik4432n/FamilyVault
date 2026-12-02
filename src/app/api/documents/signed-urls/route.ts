import { NextResponse } from "next/server";
import { z } from "zod";
import {
  hasValidStoragePathScope,
  toApiErrorResponse,
  ValidationError,
} from "@/lib/auth/permissions";
import { requireAuthenticatedApiContext } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import { createBatchPreviewSignedUrls } from "@/lib/storage/batch-signed-urls";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  canViewDocument,
  isPreviewableMimeType,
} from "@/lib/validation/documents";
import type { DocumentRecord } from "@/types/database";

const batchSignedUrlRequestSchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(50),
  mode: z.enum(["preview"]).default("preview"),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  try {
    assertSameOrigin(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Invalid request payload.");
    }

    const parsed = batchSignedUrlRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid batch signed URL request.");
    }

    const uniqueIds = Array.from(new Set(parsed.data.documentIds));
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());

    const { data: rows, error } = await supabase
      .from("documents")
      .select(
        "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
      )
      .in("id", uniqueIds)
      .eq("family_id", profile.family_id);

    if (error) {
      return NextResponse.json(
        { error: "Unable to prepare document links. Please try again." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    const authorizedDocs = ((rows ?? []) as DocumentRecord[]).filter(
      (doc) =>
        hasValidStoragePathScope(doc, profile.family_id) &&
        canViewDocument(profile, doc) &&
        isPreviewableMimeType(doc.mime_type)
    );

    const urls = await createBatchPreviewSignedUrls(supabase, authorizedDocs);

    return NextResponse.json(
      { urls },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
