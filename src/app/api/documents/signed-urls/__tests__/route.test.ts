// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireAuth = vi.fn();
const mockIsConfigured = vi.fn();
const mockCreateServerClient = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => mockIsConfigured(),
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {
    statusCode = 401;
  },
  requireAuthenticatedApiContext: () => mockRequireAuth(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => mockCreateServerClient(),
}));

import { POST as batchSignedUrlsPost } from "@/app/api/documents/signed-urls/route";
import { UnauthorizedError } from "@/lib/auth/session";
import {
  STORAGE_BUCKET_NAME,
  THUMBNAIL_SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants";
import type { DocumentRecord, ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-4111-8111-111111111111";
const doc1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const doc2 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";
const doc3 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd3";

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: familyA,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const momProfileId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

const dadImgDoc: DocumentRecord = {
  id: doc1,
  family_id: familyA,
  owner_profile_id: dadProfile.id,
  uploaded_by: dadProfile.id,
  original_filename: "card.png",
  display_name: "Card",
  storage_path: `${familyA}/${dadProfile.id}/${doc1}/card.png`,
  mime_type: "image/png",
  file_size: 2048,
  is_shared_with_family: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const sharedImgDoc: DocumentRecord = {
  ...dadImgDoc,
  id: doc2,
  owner_profile_id: momProfileId,
  uploaded_by: momProfileId,
  original_filename: "receipt.jpg",
  display_name: "Shared Receipt",
  storage_path: `${familyA}/${momProfileId}/${doc2}/receipt.jpg`,
  mime_type: "image/jpeg",
  is_shared_with_family: true,
};

const momPrivateImgDoc: DocumentRecord = {
  ...dadImgDoc,
  id: doc3,
  owner_profile_id: momProfileId,
  uploaded_by: momProfileId,
  original_filename: "mom-private.png",
  storage_path: `${familyA}/${momProfileId}/${doc3}/mom-private.png`,
  is_shared_with_family: false,
};

function createBatchMockClient(docs: DocumentRecord[]) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.in = vi.fn(() => chain);
  chain.eq = vi.fn(async () => ({ data: docs, error: null }));

  const createSignedUrls = vi.fn(async (paths: string[]) => ({
    data: paths.map((p, idx) => ({
      error: null,
      path: p,
      signedURL: `/signed-${idx}`,
      signedUrl: `https://project.supabase.co/storage/v1/object/sign/${p}?token=t${idx}`,
    })),
    error: null,
  }));

  return {
    client: {
      from: vi.fn(() => chain),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls,
        })),
      },
    },
    createSignedUrls,
  };
}

describe("POST /api/documents/signed-urls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError("Please sign in."));

    const res = await batchSignedUrlsPost(
      new Request("http://localhost/api/documents/signed-urls", {
        method: "POST",
        body: JSON.stringify({ documentIds: [doc1], mode: "preview" }),
      })
    );

    expect(res.status).toBe(401);
  });

  it("batches authorized own and family-shared image URLs in one Storage call while filtering out private docs", async () => {
    const mockDb = createBatchMockClient([
      dadImgDoc,
      sharedImgDoc,
      momPrivateImgDoc,
    ]);
    mockRequireAuth.mockResolvedValue({
      profile: dadProfile,
      supabase: mockDb.client,
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await batchSignedUrlsPost(
      new Request("http://localhost/api/documents/signed-urls", {
        method: "POST",
        body: JSON.stringify({
          documentIds: [doc1, doc2, doc3, doc1],
          mode: "preview",
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, private");

    const data = await res.json();
    expect(Object.keys(data.urls)).toEqual([doc1, doc2]);
    expect(data.urls[doc3]).toBeUndefined();

    expect(data.urls[doc1]?.ttlSeconds).toBe(THUMBNAIL_SIGNED_URL_TTL_SECONDS);
    expect(THUMBNAIL_SIGNED_URL_TTL_SECONDS).toBe(300);
    expect(mockDb.client.storage.from).toHaveBeenCalledWith(STORAGE_BUCKET_NAME);
    expect(mockDb.createSignedUrls).toHaveBeenCalledTimes(1);
    expect(mockDb.createSignedUrls).toHaveBeenCalledWith(
      [dadImgDoc.storage_path, sharedImgDoc.storage_path],
      THUMBNAIL_SIGNED_URL_TTL_SECONDS
    );
  });

  it("rejects invalid UUID arrays with 400", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });

    const res = await batchSignedUrlsPost(
      new Request("http://localhost/api/documents/signed-urls", {
        method: "POST",
        body: JSON.stringify({ documentIds: ["bad-id"] }),
      })
    );

    expect(res.status).toBe(400);
  });
});
