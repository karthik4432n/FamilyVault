"use client";

import {
  SIGNED_URL_RENEW_BUFFER_SECONDS,
} from "@/lib/constants";
import type {
  BatchSignedUrlsResponse,
  SignedDocumentUrlResponse,
} from "@/types/database";

export type SignedUrlMode = "preview" | "download";

const BATCH_REQUEST_LIMIT = 50;
const signedUrlCache = new Map<string, SignedDocumentUrlResponse>();
const inFlightRequests = new Map<string, Promise<SignedDocumentUrlResponse>>();

function cacheKey(documentId: string, mode: SignedUrlMode): string {
  return `${documentId}:${mode}`;
}

export function isSignedUrlFresh(
  entry: Pick<SignedDocumentUrlResponse, "expiresAt">,
  nowMs: number = Date.now()
): boolean {
  return entry.expiresAt - nowMs > SIGNED_URL_RENEW_BUFFER_SECONDS * 1000;
}

export function computeRenewalDelayMs(
  expiresAt: number,
  nowMs: number = Date.now()
): number {
  const renewAt = expiresAt - SIGNED_URL_RENEW_BUFFER_SECONDS * 1000;
  return Math.max(5_000, renewAt - nowMs);
}

export function clearSignedUrlCache(documentId?: string): void {
  if (!documentId) {
    signedUrlCache.clear();
    inFlightRequests.clear();
    return;
  }

  for (const mode of ["preview", "download"] as const) {
    const key = cacheKey(documentId, mode);
    signedUrlCache.delete(key);
    inFlightRequests.delete(key);
  }
}

/**
 * Fetches or automatically renews a short-lived signed URL for preview or download.
 */
export async function getFreshSignedDocumentUrl(
  documentId: string,
  mode: SignedUrlMode,
  options?: { forceRefresh?: boolean }
): Promise<SignedDocumentUrlResponse> {
  const key = cacheKey(documentId, mode);

  if (!options?.forceRefresh) {
    const cached = signedUrlCache.get(key);
    if (cached && isSignedUrlFresh(cached)) {
      return cached;
    }
  }

  const existingRequest = inFlightRequests.get(key);
  if (existingRequest) {
    return existingRequest;
  }

  const requestPromise = (async () => {
    let response: Response;
    try {
      response = await fetch(
        `/api/documents/${encodeURIComponent(documentId)}/signed-url`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
          cache: "no-store",
        }
      );
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      throw new Error(
        offline
          ? "Internet connection unavailable. Please try again."
          : "Unable to connect. Please try again."
      );
    }

    const payload = (await response.json().catch(() => ({}))) as Partial<
      SignedDocumentUrlResponse
    > & { error?: string };

    if (!response.ok || !payload.url || !payload.expiresAt) {
      throw new Error(
        payload.error ?? "Unable to prepare document link. Please try again."
      );
    }

    const result: SignedDocumentUrlResponse = {
      url: payload.url,
      expiresAt: payload.expiresAt,
      ttlSeconds: payload.ttlSeconds ?? 60,
      filename: payload.filename ?? "document",
      mimeType: payload.mimeType ?? "application/octet-stream",
    };

    signedUrlCache.set(key, result);
    return result;
  })().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, requestPromise);
  return requestPromise;
}

export function seedBatchPreviewUrls(
  entries?: Record<string, SignedDocumentUrlResponse>
): void {
  if (!entries) {
    return;
  }

  for (const [documentId, entry] of Object.entries(entries)) {
    if (entry && entry.url && isSignedUrlFresh(entry)) {
      signedUrlCache.set(cacheKey(documentId, "preview"), entry);
    }
  }
}

export function getCachedPreviewUrl(
  documentId: string,
  nowMs: number = Date.now()
): string | null {
  const cached = signedUrlCache.get(cacheKey(documentId, "preview"));
  if (cached && isSignedUrlFresh(cached, nowMs)) {
    return cached.url;
  }
  return null;
}

/**
 * Fetches preview signed URLs for multiple documents in batched API calls,
 * reusing fresh cached entries and deduplicating in-flight requests.
 */
export async function getBatchPreviewSignedUrls(
  documentIds: readonly string[],
  options?: { forceRefresh?: boolean }
): Promise<Record<string, SignedDocumentUrlResponse>> {
  const result: Record<string, SignedDocumentUrlResponse> = {};
  const missingIds: string[] = [];
  const seen = new Set<string>();

  for (const documentId of documentIds) {
    if (!documentId || seen.has(documentId)) {
      continue;
    }
    seen.add(documentId);

    const cached = !options?.forceRefresh
      ? signedUrlCache.get(cacheKey(documentId, "preview"))
      : undefined;
    if (cached && isSignedUrlFresh(cached)) {
      result[documentId] = cached;
    } else {
      missingIds.push(documentId);
    }
  }

  if (missingIds.length === 0) {
    return result;
  }

  const chunks: string[][] = [];
  for (let i = 0; i < missingIds.length; i += BATCH_REQUEST_LIMIT) {
    chunks.push(missingIds.slice(i, i + BATCH_REQUEST_LIMIT));
  }

  const chunkPromises = chunks.map(async (chunkIds) => {
    const response = await fetch("/api/documents/signed-urls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentIds: chunkIds, mode: "preview" }),
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("Unable to load preview thumbnails.");
    }

    const payload = (await response
      .json()
      .catch(() => ({}))) as Partial<BatchSignedUrlsResponse>;

    return payload.urls ?? {};
  });

  const resolvedChunks = await Promise.all(chunkPromises);
  for (const chunkUrls of resolvedChunks) {
    for (const [docId, entry] of Object.entries(chunkUrls)) {
      if (entry && entry.url && entry.expiresAt) {
        signedUrlCache.set(cacheKey(docId, "preview"), entry);
        result[docId] = entry;
      }
    }
  }

  return result;
}

/**
 * Triggers a browser download using a short-lived signed URL preserving original filename & bytes.
 */
export function triggerSignedDownload(url: string, filename: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener noreferrer";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
