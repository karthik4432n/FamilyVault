import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSignedUrlCache,
  computeRenewalDelayMs,
  getBatchPreviewSignedUrls,
  getCachedPreviewUrl,
  getFreshSignedDocumentUrl,
  isSignedUrlFresh,
  seedBatchPreviewUrls,
} from "@/lib/signed-url-client";

describe("Signed URL client cache & automatic renewal", () => {
  beforeEach(() => {
    clearSignedUrlCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("caches fresh signed URLs and automatically renews before expiry buffer", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: "https://signed.example/token-1",
          expiresAt: Date.now() + 60_000,
          ttlSeconds: 60,
          filename: "passport.pdf",
          mimeType: "application/pdf",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: "https://signed.example/token-2",
          expiresAt: Date.now() + 120_000,
          ttlSeconds: 60,
          filename: "passport.pdf",
          mimeType: "application/pdf",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    // First call hits API
    const first = await getFreshSignedDocumentUrl("doc-1", "preview");
    expect(first.url).toBe("https://signed.example/token-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Within freshness window (30s elapsed, 30s left > 15s buffer): reuses cache
    vi.advanceTimersByTime(30_000);
    const cached = await getFreshSignedDocumentUrl("doc-1", "preview");
    expect(cached.url).toBe("https://signed.example/token-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Advance past renewal buffer (50s elapsed, 10s left < 15s buffer): auto-renews
    vi.advanceTimersByTime(20_000);
    const renewed = await getFreshSignedDocumentUrl("doc-1", "preview");
    expect(renewed.url).toBe("https://signed.example/token-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("deduplicates concurrent in-flight requests for the same document and mode", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        url: "https://signed.example/shared-token",
        expiresAt: Date.now() + 60_000,
        ttlSeconds: 60,
        filename: "scan.png",
        mimeType: "image/png",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([
      getFreshSignedDocumentUrl("doc-2", "download"),
      getFreshSignedDocumentUrl("doc-2", "download"),
    ]);

    expect(a.url).toBe("https://signed.example/shared-token");
    expect(b.url).toBe("https://signed.example/shared-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("computes safe freshness and renewal timer delays", () => {
    const now = Date.now();
    expect(isSignedUrlFresh({ expiresAt: now + 20_000 }, now)).toBe(true);
    expect(isSignedUrlFresh({ expiresAt: now + 10_000 }, now)).toBe(false);
    expect(computeRenewalDelayMs(now + 60_000, now)).toBe(45_000);
    expect(computeRenewalDelayMs(now + 5_000, now)).toBe(5_000);
  });

  it("batches uncached preview URLs into one request and reuses seeded entries", async () => {
    const now = Date.now();
    seedBatchPreviewUrls({
      "doc-seeded": {
        url: "https://project.supabase.co/storage/v1/object/sign/seeded.png?token=abc",
        expiresAt: now + 60_000,
        ttlSeconds: 60,
        filename: "seeded.png",
        mimeType: "image/png",
      },
    });

    expect(getCachedPreviewUrl("doc-seeded")).toContain("seeded.png");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          urls: {
            "doc-a": {
              url: "https://project.supabase.co/storage/v1/object/sign/a.png?token=1",
              expiresAt: now + 60_000,
              ttlSeconds: 60,
              filename: "a.png",
              mimeType: "image/png",
            },
            "doc-b": {
              url: "https://project.supabase.co/storage/v1/object/sign/b.jpg?token=2",
              expiresAt: now + 60_000,
              ttlSeconds: 60,
              filename: "b.jpg",
              mimeType: "image/jpeg",
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          urls: {
            "doc-seeded": {
              url: "https://project.supabase.co/storage/v1/object/sign/seeded.png?token=fresh",
              expiresAt: now + 300_000,
              ttlSeconds: 300,
              filename: "seeded.png",
              mimeType: "image/png",
            },
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const urls = await getBatchPreviewSignedUrls([
      "doc-seeded",
      "doc-a",
      "doc-b",
      "doc-a",
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/documents/signed-urls",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          documentIds: ["doc-a", "doc-b"],
          mode: "preview",
        }),
      })
    );
    expect(Object.keys(urls)).toEqual(["doc-seeded", "doc-a", "doc-b"]);
    expect(getCachedPreviewUrl("doc-a")).toContain("a.png");

    // forceRefresh bypasses cached entry and requests a new signed URL
    const refreshed = await getBatchPreviewSignedUrls(["doc-seeded"], {
      forceRefresh: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(refreshed["doc-seeded"]?.url).toContain("token=fresh");
  });
});
