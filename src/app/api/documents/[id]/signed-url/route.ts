import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authorizeDocumentAction,
  toApiErrorResponse,
  ValidationError,
} from "@/lib/auth/permissions";
import { requireAuthenticatedApiContext } from "@/lib/auth/session";
import {
  SIGNED_URL_TTL_SECONDS,
  STORAGE_BUCKET_NAME,
} from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/env";
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildDownloadFilename,
  isPreviewableMimeType,
} from "@/lib/validation/documents";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const signedUrlRequestSchema = z.object({
  mode: z.enum(["preview", "download"]),
});

export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Invalid request payload.");
    }

    const parsed = signedUrlRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid signed URL mode requested.");
    }

    const { mode } = parsed.data;

    const doc = await authorizeDocumentAction({
      supabase,
      actor: profile,
      documentId: id,
      action: mode,
    });

    if (mode === "preview" && !isPreviewableMimeType(doc.mime_type)) {
      throw new ValidationError(
        "In-browser preview is only available for PDF and image files."
      );
    }

    const downloadFilename = buildDownloadFilename(
      doc.display_name,
      doc.original_filename
    );

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET_NAME)
      .createSignedUrl(
        doc.storage_path,
        SIGNED_URL_TTL_SECONDS,
        mode === "download" ? { download: downloadFilename } : undefined
      );

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: "Unable to prepare document link. Please try again." },
        { status: 502 }
      );
    }

    const expiresAt = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;

    return NextResponse.json(
      {
        url: data.signedUrl,
        expiresAt,
        ttlSeconds: SIGNED_URL_TTL_SECONDS,
        filename: mode === "download" ? downloadFilename : doc.original_filename,
        mimeType: doc.mime_type,
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
