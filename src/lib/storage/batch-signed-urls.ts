import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STORAGE_BUCKET_NAME,
  THUMBNAIL_SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants";
import type { DocumentRecord, SignedDocumentUrlResponse } from "@/types/database";

const BATCH_SIGN_CHUNK_SIZE = 50;

export type SignableDocumentSummary = Pick<
  DocumentRecord,
  "id" | "storage_path" | "original_filename" | "mime_type"
>;

/**
 * Generates short-lived preview signed URLs for multiple documents in parallel
 * batch Storage calls instead of N sequential createSignedUrl round trips.
 */
export async function createBatchPreviewSignedUrls(
  supabase: SupabaseClient,
  documents: readonly SignableDocumentSummary[],
  ttlSeconds: number = THUMBNAIL_SIGNED_URL_TTL_SECONDS
): Promise<Record<string, SignedDocumentUrlResponse>> {
  if (documents.length === 0) {
    return {};
  }

  const docsByPath = new Map<string, SignableDocumentSummary[]>();
  for (const doc of documents) {
    const list = docsByPath.get(doc.storage_path);
    if (list) {
      list.push(doc);
    } else {
      docsByPath.set(doc.storage_path, [doc]);
    }
  }

  const uniquePaths = Array.from(docsByPath.keys());
  const chunks: string[][] = [];
  for (let i = 0; i < uniquePaths.length; i += BATCH_SIGN_CHUNK_SIZE) {
    chunks.push(uniquePaths.slice(i, i + BATCH_SIGN_CHUNK_SIZE));
  }

  const bucket = supabase.storage.from(STORAGE_BUCKET_NAME);
  if (typeof bucket.createSignedUrls !== "function") {
    return {};
  }

  const chunkResults = await Promise.all(
    chunks.map((chunkPaths) =>
      bucket.createSignedUrls(chunkPaths, ttlSeconds)
    )
  );

  const expiresAt = Date.now() + ttlSeconds * 1000;
  const result: Record<string, SignedDocumentUrlResponse> = {};

  for (const chunkResult of chunkResults) {
    if (chunkResult.error || !Array.isArray(chunkResult.data)) {
      continue;
    }

    for (const item of chunkResult.data) {
      if (item.error || !item.path || !item.signedUrl) {
        continue;
      }

      const matchedDocs = docsByPath.get(item.path);
      if (!matchedDocs) {
        continue;
      }

      for (const doc of matchedDocs) {
        result[doc.id] = {
          url: item.signedUrl,
          expiresAt,
          ttlSeconds,
          filename: doc.original_filename,
          mimeType: doc.mime_type,
        };
      }
    }
  }

  return result;
}
