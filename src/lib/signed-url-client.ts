"use client";

import {
  SIGNED_URL_RENEW_BUFFER_SECONDS,
} from "@/lib/constants";
import type { SignedDocumentUrlResponse } from "@/types/database";

export type SignedUrlMode = "preview" | "download";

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
