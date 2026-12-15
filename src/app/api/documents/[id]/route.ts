import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  authorizeDocumentAction,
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
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { renameDocumentSchema } from "@/lib/validation/documents";
import type { DocumentRecord } from "@/types/database";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function removeStorageObjectWithRetry(
  supabase: SupabaseClient,
  storagePath: string
): Promise<boolean> {
  const bucket = supabase.storage.from(STORAGE_BUCKET_NAME);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { error } = await bucket.remove([storagePath]);
      if (!error) {
        return true;
      }
    } catch {
      // Retry once on transient failure
    }
  }
  return false;
}

export async function GET(_request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  try {
    const { id } = await context.params;
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());

    const doc = await authorizeDocumentAction({
      supabase,
      actor: profile,
      documentId: id,
      action: "view",
    });

    return NextResponse.json(
      { document: doc },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503, headers: NO_STORE_HEADERS }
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

    const parsed = renameDocumentSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Please enter a valid document name."
      );
    }

    const doc = await authorizeDocumentAction({
      supabase,
      actor: profile,
      documentId: id,
      action: "rename",
    });

    let updateQuery = supabase
      .from("documents")
      .update({ display_name: parsed.data.displayName })
      .eq("id", doc.id)
      .eq("family_id", profile.family_id);

    if (profile.role === "individual") {
      updateQuery = updateQuery.eq("owner_profile_id", profile.id);
    }

    const { data: updated, error } = await updateQuery
      .select(
        "id, family_id, owner_profile_id, uploaded_by, original_filename, display_name, storage_path, mime_type, file_size, is_shared_with_family, created_at, updated_at"
      )
      .single<DocumentRecord>();

    if (error) {
      const isPermissionDenied =
        error.code === "42501" || error.code === "PGRST116";
      return NextResponse.json(
        { error: "Unable to rename document. Please try again." },
        {
          status: isPermissionDenied ? 403 : 502,
          headers: NO_STORE_HEADERS,
        }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { error: "Unable to rename document. Please try again." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    try {
      revalidatePath("/");
      revalidatePath("/documents");
    } catch {
      // Ignore outside Next.js request lifecycle (e.g., unit tests)
    }

    return NextResponse.json(
      { document: updated },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const authCtx = await requireAuthenticatedApiContext();
    const { profile } = authCtx;
    const supabase = authCtx.supabase ?? (await createSupabaseServerClient());

    // Enforces individual-only delete policy before touching DB or Storage
    const doc = await authorizeDocumentAction({
      supabase,
      actor: profile,
      documentId: id,
      action: "delete",
    });

    const { error: dbError, count } = await supabase
      .from("documents")
      .delete({ count: "exact" })
      .eq("id", doc.id)
      .eq("family_id", profile.family_id)
      .eq("owner_profile_id", profile.id);

    if (dbError || !count) {
      return NextResponse.json(
        { error: "You do not have permission to delete this document." },
        { status: 403 }
      );
    }

    // Remove the underlying private storage object under the user's RLS-enforced JWT,
    // retrying once on transient failure.
    const storageRemoved = await removeStorageObjectWithRetry(
      supabase,
      doc.storage_path
    );

    if (!storageRemoved) {
      console.warn("Storage cleanup pending after document deletion:", doc.id);
    }

    try {
      revalidatePath("/");
      revalidatePath("/documents");
    } catch {
      // Ignore outside Next.js request lifecycle (e.g., unit tests)
    }

    return NextResponse.json(
      {
        ok: true,
        deleted: true,
        deletedId: doc.id,
        ...(storageRemoved ? {} : { storageCleanupPending: true }),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
