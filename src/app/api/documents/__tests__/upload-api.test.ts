// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireAuth = vi.fn();
const mockIsConfigured = vi.fn();
const mockCreateServerClient = vi.fn();
const mockCreateAdminClient = vi.fn();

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
  createSupabaseAdminClient: () => mockCreateAdminClient(),
}));

import { POST as finalizeDocumentPost } from "@/app/api/documents/route";
import {
  DELETE as cleanupUploadDelete,
  POST as prepareUploadUrlPost,
} from "@/app/api/documents/upload-url/route";
import { UnauthorizedError } from "@/lib/auth/session";
import { MAX_FILE_SIZE_BYTES, STORAGE_BUCKET_NAME } from "@/lib/constants";
import type { ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-4111-8111-111111111111";
const familyB = "22222222-2222-4222-8222-222222222222";
const FIVE_POINT_26_MB = 5_515_510; // ~5.26 MB (exceeds Vercel's 4.5 MB limit)

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: familyA,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const momProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  auth_user_id: "auth-mom",
  family_id: familyA,
  full_name: "Mom",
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

const externalProfile: ProfileRecord = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  auth_user_id: "auth-ext",
  family_id: familyB,
  full_name: "External User",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

function createDirectUploadSupabaseMock(options?: {
  targetProfileLookup?: ProfileRecord | null;
  signedUploadError?: { message: string } | null;
  objectInfo?: { size?: number; contentType?: string } | null;
  objectInfoError?: { message: string } | null;
  existingDoc?: { id: string } | null;
  existingDocError?: { message: string } | null;
  insertError?: { message: string } | null;
}) {
  const createSignedUploadUrl = vi.fn(async (path: string) => {
    if (options?.signedUploadError) {
      return { data: null, error: options.signedUploadError };
    }
    return {
      data: {
        signedUrl: `https://project.supabase.co/storage/v1/object/upload/sign/${STORAGE_BUCKET_NAME}/${path}?token=upload-tok`,
        path,
        token: "upload-tok",
      },
      error: null,
    };
  });

  const storageInfo = vi.fn(async (path: string) => {
    if (options?.objectInfoError || options?.objectInfo === null) {
      return {
        data: null,
        error: options?.objectInfoError ?? { message: "NoSuchKey" },
      };
    }
    return {
      data: {
        id: "obj-1",
        version: "1",
        name: path,
        bucket_id: STORAGE_BUCKET_NAME,
        created_at: "2026-12-15T07:00:00Z",
        size: options?.objectInfo?.size ?? 1024,
        content_type: options?.objectInfo?.contentType ?? "application/pdf",
      },
      error: null,
    };
  });

  const storageRemove = vi.fn(async () => ({ error: null }));

  const insertedRecords: Record<string, unknown>[] = [];
  const docInsert = vi.fn((payload: Record<string, unknown>) => {
    insertedRecords.push(payload);
    return {
      select: () => ({
        single: async () =>
          options?.insertError
            ? { data: null, error: options.insertError }
            : {
                data: {
                  ...payload,
                  created_at: "2026-12-15T07:00:00Z",
                  updated_at: "2026-12-15T07:00:00Z",
                },
                error: null,
              },
      }),
    };
  });

  const docSelectChain: Record<string, unknown> = {};
  docSelectChain.eq = vi.fn(() => docSelectChain);
  docSelectChain.maybeSingle = vi.fn(async () => ({
    data: options?.existingDoc ?? null,
    error: options?.existingDocError ?? null,
  }));

  const profileChain: Record<string, unknown> = {};
  profileChain.select = vi.fn(() => profileChain);
  profileChain.eq = vi.fn(() => profileChain);
  profileChain.maybeSingle = vi.fn(async () => ({
    data: options?.targetProfileLookup ?? null,
    error: null,
  }));

  const from = vi.fn((table: string) => {
    if (table === "profiles") return profileChain;
    return {
      insert: docInsert,
      select: vi.fn(() => docSelectChain),
    };
  });

  return {
    client: {
      from,
      storage: {
        from: vi.fn(() => ({
          createSignedUploadUrl,
          info: storageInfo,
          remove: storageRemove,
        })),
      },
    },
    createSignedUploadUrl,
    storageInfo,
    storageRemove,
    docInsert,
    insertedRecords,
  };
}

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Direct-to-Supabase signed upload & finalize API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
  });

  it("rejects unauthenticated callers on upload-url and finalize with 401", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError("Please sign in."));

    const prepRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "test.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
      })
    );
    expect(prepRes.status).toBe(401);

    const finRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
        storagePath: "a/b/c/d.pdf",
        originalFilename: "test.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
      })
    );
    expect(finRes.status).toBe(401);
  });

  it("rejects multipart/form-data file uploads on POST /api/documents (415) so file bytes never pass through Vercel", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "test.pdf", {
        type: "application/pdf",
      })
    );

    const res = await finalizeDocumentPost(
      new Request("http://localhost/api/documents", {
        method: "POST",
        body: form,
      })
    );
    expect(res.status).toBe(415);
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("prepares signed upload URL and finalizes a 5.26 MB JPG for an individual account", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock({
      objectInfo: { size: FIVE_POINT_26_MB, contentType: "image/jpeg" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const prepRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "HighRes_Family_Photo.jpg",
        mimeType: "image/jpeg",
        fileSize: FIVE_POINT_26_MB,
      })
    );
    expect(prepRes.status).toBe(200);

    const prepData = await prepRes.json();
    expect(prepData.token).toBe("upload-tok");
    expect(prepData.ownerProfileId).toBe(dadProfile.id);
    expect(prepData.fileSize).toBe(FIVE_POINT_26_MB);
    expect(prepData.storagePath).toMatch(
      new RegExp(
        `^${familyA}/${dadProfile.id}/[0-9a-f-]+/HighRes_Family_Photo\\.jpg$`
      )
    );
    expect(mockDb.createSignedUploadUrl).toHaveBeenCalledWith(
      prepData.storagePath
    );

    const finRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: prepData.documentId,
        storagePath: prepData.storagePath,
        originalFilename: "HighRes_Family_Photo.jpg",
        mimeType: "image/jpeg",
        fileSize: FIVE_POINT_26_MB,
      })
    );
    expect(finRes.status).toBe(201);

    const finData = await finRes.json();
    expect(finData.document.owner_profile_id).toBe(dadProfile.id);
    expect(finData.document.uploaded_by).toBe(dadProfile.id);
    expect(finData.document.file_size).toBe(FIVE_POINT_26_MB);
    expect(finData.document.mime_type).toBe("image/jpeg");
    expect(mockDb.storageInfo).toHaveBeenCalledWith(prepData.storagePath);
  });

  it("rejects individual account spoofing another member's ownerProfileId (403)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const res = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "scan.png",
        mimeType: "image/png",
        fileSize: 2048,
        ownerProfileId: momProfile.id,
      })
    );
    expect(res.status).toBe(403);
    expect(mockDb.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("supports common family account member uploads and All Family shared uploads while blocking external profiles", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDb = createDirectUploadSupabaseMock({
      targetProfileLookup: null,
      objectInfo: { size: 4096, contentType: "application/pdf" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const externalRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "doc.pdf",
        mimeType: "application/pdf",
        fileSize: 4096,
        ownerProfileId: externalProfile.id,
      })
    );
    expect(externalRes.status).toBe(403);
    expect(mockDb.createSignedUploadUrl).not.toHaveBeenCalled();

    const sharedPrep = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "family-insurance.pdf",
        mimeType: "application/pdf",
        fileSize: 4096,
        ownerProfileId: "all_family",
        shareWithFamily: true,
      })
    );
    expect(sharedPrep.status).toBe(200);
    const sharedPrepData = await sharedPrep.json();
    expect(sharedPrepData.ownerProfileId).toBe(commonProfile.id);
    expect(sharedPrepData.isSharedWithFamily).toBe(true);
    expect(sharedPrepData.ownerName).toBe("All Family");

    const sharedFin = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: sharedPrepData.documentId,
        storagePath: sharedPrepData.storagePath,
        originalFilename: "family-insurance.pdf",
        mimeType: "application/pdf",
        fileSize: 4096,
        ownerProfileId: "all_family",
        shareWithFamily: true,
      })
    );
    expect(sharedFin.status).toBe(201);
    const sharedFinData = await sharedFin.json();
    expect(sharedFinData.document.is_shared_with_family).toBe(true);
    expect(sharedFinData.document.owner_name).toBe("All Family");
  });

  it("allows individual member to share an uploaded document with All Family Members", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock({
      objectInfo: { size: 2048, contentType: "application/pdf" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const prepRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "house-deed.pdf",
        mimeType: "application/pdf",
        fileSize: 2048,
        shareWithFamily: true,
      })
    );
    expect(prepRes.status).toBe(200);
    const prepData = await prepRes.json();

    const finRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: prepData.documentId,
        storagePath: prepData.storagePath,
        originalFilename: "house-deed.pdf",
        mimeType: "application/pdf",
        fileSize: 2048,
        shareWithFamily: true,
      })
    );
    expect(finRes.status).toBe(201);
    const finData = await finRes.json();
    expect(finData.document.owner_profile_id).toBe(dadProfile.id);
    expect(finData.document.is_shared_with_family).toBe(true);
  });

  it("rejects invalid formats, empty files, and oversized files above 25 MB with clear error", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const badExtRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "malware.exe",
        mimeType: "application/octet-stream",
        fileSize: 1024,
      })
    );
    expect(badExtRes.status).toBe(400);

    const emptyRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "empty.pdf",
        mimeType: "application/pdf",
        fileSize: 0,
      })
    );
    expect(emptyRes.status).toBe(400);

    const oversizedRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "huge.pdf",
        mimeType: "application/pdf",
        fileSize: MAX_FILE_SIZE_BYTES + 1,
      })
    );
    expect(oversizedRes.status).toBe(400);
    const oversizedJson = await oversizedRes.json();
    expect(oversizedJson.error).toMatch(/maximum allowed size is 25 mb/i);

    expect(mockDb.createSignedUploadUrl).not.toHaveBeenCalled();
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("prevents path traversal and gives duplicate filenames unique storage paths", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock({
      objectInfo: { size: 1024, contentType: "application/pdf" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const prep1 = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "../../secret/passport.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
      })
    );
    const data1 = await prep1.json();
    expect(data1.originalFilename).toBe("passport.pdf");
    expect(data1.storagePath).not.toContain("..");

    const prep2 = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "passport.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
      })
    );
    const data2 = await prep2.json();
    expect(data2.storagePath).not.toBe(data1.storagePath);
  });

  it("refuses to insert DB row when object does not exist in Storage (400)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createDirectUploadSupabaseMock({
      objectInfo: null,
      objectInfoError: { message: "NoSuchKey" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const prepRes = await prepareUploadUrlPost(
      jsonRequest("http://localhost/api/documents/upload-url", "POST", {
        filename: "receipt.jpg",
        mimeType: "image/jpeg",
        fileSize: 1024,
      })
    );
    const prepData = await prepRes.json();

    const finRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: prepData.documentId,
        storagePath: prepData.storagePath,
        originalFilename: "receipt.jpg",
        mimeType: "image/jpeg",
        fileSize: 1024,
      })
    );
    expect(finRes.status).toBe(400);
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("cleans up uploaded object if stored size exceeds 25 MB or DB insert fails", async () => {
    // 1. Stored object exceeds 25 MB (bypassing client claim)
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockOversized = createDirectUploadSupabaseMock({
      objectInfo: { size: MAX_FILE_SIZE_BYTES + 100, contentType: "image/jpeg" },
    });
    mockCreateServerClient.mockResolvedValue(mockOversized.client);

    const prepOver = await (
      await prepareUploadUrlPost(
        jsonRequest("http://localhost/api/documents/upload-url", "POST", {
          filename: "spoofed.jpg",
          mimeType: "image/jpeg",
          fileSize: 1024,
        })
      )
    ).json();

    const finOverRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: prepOver.documentId,
        storagePath: prepOver.storagePath,
        originalFilename: "spoofed.jpg",
        mimeType: "image/jpeg",
        fileSize: 1024,
      })
    );
    expect(finOverRes.status).toBe(400);
    expect(mockOversized.storageRemove).toHaveBeenCalledWith([
      prepOver.storagePath,
    ]);
    expect(mockOversized.docInsert).not.toHaveBeenCalled();

    // 2. Common family DB insert failure triggers admin rollback cleanup
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDbFail = createDirectUploadSupabaseMock({
      targetProfileLookup: momProfile,
      objectInfo: { size: 2048, contentType: "application/pdf" },
      insertError: { message: "DB connection lost" },
    });
    mockCreateServerClient.mockResolvedValue(mockDbFail.client);

    const adminRemove = vi.fn(async () => ({ error: null }));
    const adminStorageFrom = vi.fn(() => ({ remove: adminRemove }));
    mockCreateAdminClient.mockReturnValue({
      storage: { from: adminStorageFrom },
    });

    const prepFam = await (
      await prepareUploadUrlPost(
        jsonRequest("http://localhost/api/documents/upload-url", "POST", {
          filename: "form.pdf",
          mimeType: "application/pdf",
          fileSize: 2048,
          ownerProfileId: momProfile.id,
        })
      )
    ).json();

    const finFailRes = await finalizeDocumentPost(
      jsonRequest("http://localhost/api/documents", "POST", {
        documentId: prepFam.documentId,
        storagePath: prepFam.storagePath,
        originalFilename: "form.pdf",
        mimeType: "application/pdf",
        fileSize: 2048,
        ownerProfileId: momProfile.id,
      })
    );
    expect(finFailRes.status).toBe(500);
    expect(adminStorageFrom).toHaveBeenCalledWith(STORAGE_BUCKET_NAME);
    expect(adminRemove).toHaveBeenCalledWith([prepFam.storagePath]);
  });

  it("allows cleanup DELETE for uncommitted orphans and blocks cleanup for committed docs (409)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockUncommitted = createDirectUploadSupabaseMock({ existingDoc: null });
    mockCreateServerClient.mockResolvedValue(mockUncommitted.client);

    const orphanPath = `${familyA}/${dadProfile.id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd1/orphan.jpg`;
    const delOk = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
        storagePath: orphanPath,
      })
    );
    expect(delOk.status).toBe(200);
    expect(mockUncommitted.storageRemove).toHaveBeenCalledTimes(1);
    expect(mockUncommitted.storageRemove).toHaveBeenCalledWith([orphanPath]);

    // Committed document cannot be removed via cleanup endpoint
    const mockCommitted = createDirectUploadSupabaseMock({
      existingDoc: { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1" },
    });
    mockCreateServerClient.mockResolvedValue(mockCommitted.client);

    const delBlocked = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
        storagePath: orphanPath,
      })
    );
    expect(delBlocked.status).toBe(409);
    expect(mockCommitted.storageRemove).not.toHaveBeenCalled();
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("aborts cleanup DELETE with 502 and skips Storage deletion when committedDoc lookup errors", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockLookupError = createDirectUploadSupabaseMock({
      existingDoc: null,
      existingDocError: { message: "Database timeout" },
    });
    mockCreateServerClient.mockResolvedValue(mockLookupError.client);

    const orphanPath = `${familyA}/${commonProfile.id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd2/orphan.pdf`;
    const res = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
        storagePath: orphanPath,
      })
    );
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body.error).toBe("Unable to verify upload status. Please try again.");
    expect(mockLookupError.storageRemove).not.toHaveBeenCalled();
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("rejects cleanup DELETE with 403 when storagePath is outside caller's allowed prefix", async () => {
    // Individual caller attempting another member's prefix in the same family
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockIndividualOther = createDirectUploadSupabaseMock({
      existingDoc: null,
    });
    mockCreateServerClient.mockResolvedValue(mockIndividualOther.client);

    const momPath = `${familyA}/${momProfile.id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd3/mom.pdf`;
    const resIndividualOther = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
        storagePath: momPath,
      })
    );
    expect(resIndividualOther.status).toBe(403);
    expect(mockIndividualOther.storageRemove).not.toHaveBeenCalled();
    expect(mockCreateAdminClient).not.toHaveBeenCalled();

    // Family caller attempting another family's prefix or an external profile owner
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockFamilyOther = createDirectUploadSupabaseMock({
      targetProfileLookup: null,
      existingDoc: null,
    });
    mockCreateServerClient.mockResolvedValue(mockFamilyOther.client);

    const otherFamilyPath = `${familyB}/${externalProfile.id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd4/ext.pdf`;
    const resOtherFamily = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
        storagePath: otherFamilyPath,
      })
    );
    expect(resOtherFamily.status).toBe(403);
    expect(mockFamilyOther.storageRemove).not.toHaveBeenCalled();
    expect(mockCreateAdminClient).not.toHaveBeenCalled();

    const spoofedOwnerPath = `${familyA}/${externalProfile.id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd5/ext.pdf`;
    const resSpoofedOwner = await cleanupUploadDelete(
      jsonRequest("http://localhost/api/documents/upload-url", "DELETE", {
        documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd5",
        storagePath: spoofedOwnerPath,
      })
    );
    expect(resSpoofedOwner.status).toBe(403);
    expect(mockFamilyOther.storageRemove).not.toHaveBeenCalled();
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });
});
