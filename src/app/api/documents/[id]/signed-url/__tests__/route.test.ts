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
  getAccessibleFamilyMembers: vi.fn(async () => []),
  requireAuthenticatedApiContext: () => mockRequireAuth(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => mockCreateServerClient(),
}));

import { POST as signedUrlPost } from "@/app/api/documents/[id]/signed-url/route";
import { UnauthorizedError } from "@/lib/auth/session";
import { SIGNED_URL_TTL_SECONDS, STORAGE_BUCKET_NAME } from "@/lib/constants";
import type { DocumentRecord, ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-4111-8111-111111111111";
const docId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: familyA,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const commonProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
  auth_user_id: "auth-family",
  family_id: familyA,
  full_name: "Family Account",
  role: "family",
  created_at: "2026-01-01T00:00:00Z",
};

const dadPdfDoc: DocumentRecord = {
  id: docId,
  family_id: familyA,
  owner_profile_id: dadProfile.id,
  uploaded_by: dadProfile.id,
  original_filename: "Passport_2026.pdf",
  display_name: "Dad Passport",
  storage_path: `${familyA}/${dadProfile.id}/${docId}/Passport_2026.pdf`,
  mime_type: "application/pdf",
  file_size: 4096,
  is_shared_with_family: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const dadDocxDoc: DocumentRecord = {
  ...dadPdfDoc,
  original_filename: "tax_notes.docx",
  storage_path: `${familyA}/${dadProfile.id}/${docId}/tax_notes.docx`,
  mime_type:
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

function createMockClient(
  doc: DocumentRecord | null,
  signedResult: { data: { signedUrl: string } | null; error: unknown } = {
    data: { signedUrl: "https://storage.example.supabase.co/signed-token" },
    error: null,
  }
) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data: doc, error: null }));

  const createSignedUrl = vi.fn(async () => signedResult);

  return {
    client: {
      from: vi.fn(() => chain),
      storage: {
        from: vi.fn(() => ({
          createSignedUrl,
        })),
      },
    },
    createSignedUrl,
  };
}

describe("POST /api/documents/[id]/signed-url", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
  });

  it("rejects unauthenticated callers with 401", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError("Please sign in."));

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "download" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(401);
  });

  it("issues short-lived download signed URL with original_filename for common family account", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDb = createMockClient(dadPdfDoc);
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "download" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, private");

    const data = await res.json();
    expect(data.url).toBe("https://storage.example.supabase.co/signed-token");
    expect(data.ttlSeconds).toBe(SIGNED_URL_TTL_SECONDS);
    expect(data.filename).toBe("Dad Passport.pdf");
    expect(data.mimeType).toBe("application/pdf");

    expect(mockDb.client.storage.from).toHaveBeenCalledWith(STORAGE_BUCKET_NAME);
    expect(mockDb.createSignedUrl).toHaveBeenCalledWith(
      dadPdfDoc.storage_path,
      SIGNED_URL_TTL_SECONDS,
      { download: "Dad Passport.pdf" }
    );
  });

  it("issues inline preview signed URL for PDFs and images without download disposition", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createMockClient(dadPdfDoc);
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "preview" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(200);
    expect(mockDb.createSignedUrl).toHaveBeenCalledWith(
      dadPdfDoc.storage_path,
      SIGNED_URL_TTL_SECONDS,
      undefined
    );
  });

  it("rejects preview URL requests for non-previewable formats like DOCX (400)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createMockClient(dadDocxDoc);
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "preview" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(400);
    expect(mockDb.createSignedUrl).not.toHaveBeenCalled();
  });

  it("blocks unauthorized access to another member's document (404)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createMockClient(null);
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "download" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(404);
    expect(mockDb.createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns 502 if Supabase Storage fails to sign the URL", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createMockClient(dadPdfDoc, {
      data: null,
      error: { message: "Signing error" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await signedUrlPost(
      new Request(`http://localhost/api/documents/${docId}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "download" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(502);
  });
});
