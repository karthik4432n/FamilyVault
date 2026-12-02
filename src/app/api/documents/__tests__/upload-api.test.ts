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

import { POST as uploadPost } from "@/app/api/documents/route";
import { UnauthorizedError } from "@/lib/auth/session";
import { MAX_FILE_SIZE_BYTES, STORAGE_BUCKET_NAME } from "@/lib/constants";
import type { ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-4111-8111-111111111111";
const familyB = "22222222-2222-4222-8222-222222222222";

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

function createUploadSupabaseMock(options?: {
  targetProfileLookup?: ProfileRecord | null;
  storageError?: { message: string } | null;
  insertError?: { message: string } | null;
}) {
  const storageUpload = vi.fn<
    (
      path: string,
      bytes: Uint8Array,
      opts: { contentType: string; upsert: boolean }
    ) => Promise<{ error: { message: string } | null }>
  >(async () => ({
    error: options?.storageError ?? null,
  }));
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
                  created_at: "2026-12-01T10:00:00Z",
                  updated_at: "2026-12-01T10:00:00Z",
                },
                error: null,
              },
      }),
    };
  });

  const profileChain: Record<string, unknown> = {};
  profileChain.select = vi.fn(() => profileChain);
  profileChain.eq = vi.fn(() => profileChain);
  profileChain.maybeSingle = vi.fn(async () => ({
    data: options?.targetProfileLookup ?? null,
    error: null,
  }));

  const from = vi.fn((table: string) => {
    if (table === "profiles") return profileChain;
    return { insert: docInsert };
  });

  return {
    client: {
      from,
      storage: {
        from: vi.fn(() => ({
          upload: storageUpload,
          remove: storageRemove,
        })),
      },
    },
    storageUpload,
    storageRemove,
    docInsert,
    insertedRecords,
  };
}

const PDF_BYTES = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37,
]);
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const JPG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const DOCX_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

function buildFormRequest(formData: FormData) {
  return new Request("http://localhost/api/documents", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/documents upload & storage API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
  });

  it("rejects unauthenticated uploads with 401", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError("Please sign in."));
    const form = new FormData();
    form.append("file", new File([PDF_BYTES], "test.pdf", { type: "application/pdf" }));

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(401);
  });

  it("uploads individual file byte-for-byte with automatic owner assignment and original filename fallback", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const exactBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const form = new FormData();
    form.append(
      "file",
      new File([exactBytes], "Passport_2026.pdf", { type: "application/pdf" })
    );

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(201);

    const json = await res.json();
    expect(json.document.owner_profile_id).toBe(dadProfile.id);
    expect(json.document.uploaded_by).toBe(dadProfile.id);
    expect(json.document.original_filename).toBe("Passport_2026.pdf");
    expect(json.document.display_name).toBe("Passport_2026.pdf");
    expect(json.document.mime_type).toBe("application/pdf");
    expect(json.document.file_size).toBe(exactBytes.byteLength);
    expect(json.document.storage_path).toMatch(
      new RegExp(`^${familyA}/${dadProfile.id}/[0-9a-f-]+/Passport_2026\\.pdf$`)
    );

    expect(mockDb.storageUpload).toHaveBeenCalledTimes(1);
    const [calledPath, calledBytes, calledOpts] = mockDb.storageUpload.mock.calls[0];
    expect(calledPath).toBe(json.document.storage_path);
    expect(Array.from(calledBytes as Uint8Array)).toEqual(Array.from(exactBytes));
    expect(calledOpts).toEqual({
      contentType: "application/pdf",
      upsert: false,
    });
  });

  it("rejects individual account spoofing another member's ownerProfileId (403)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([PNG_BYTES], "scan.png", { type: "image/png" })
    );
    form.append("ownerProfileId", momProfile.id);

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(403);
    expect(mockDb.storageUpload).not.toHaveBeenCalled();
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("allows common family account to upload for a valid family member with custom display name", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDb = createUploadSupabaseMock({ targetProfileLookup: momProfile });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([PNG_BYTES], "IMG_99.png", {
        type: "image/png",
      })
    );
    form.append("displayName", "Mom Insurance Card");
    form.append("ownerProfileId", momProfile.id);

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(201);

    const json = await res.json();
    expect(json.document.owner_profile_id).toBe(momProfile.id);
    expect(json.document.uploaded_by).toBe(commonProfile.id);
    expect(json.document.display_name).toBe("Mom Insurance Card");
    expect(json.document.original_filename).toBe("IMG_99.png");
    expect(json.document.owner_name).toBe("Mom");
  });

  it("allows common family account to upload shared document for All Family Members and rejects external profiles (403)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDb = createUploadSupabaseMock({ targetProfileLookup: null });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([PDF_BYTES], "doc.pdf", { type: "application/pdf" })
    );
    form.append("ownerProfileId", externalProfile.id);

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(403);
    expect(mockDb.storageUpload).not.toHaveBeenCalled();

    // Common account uploading for All Family Members
    const formAllFamily = new FormData();
    formAllFamily.append(
      "file",
      new File([PDF_BYTES], "family-insurance.pdf", { type: "application/pdf" })
    );
    formAllFamily.append("ownerProfileId", "all_family");

    const resShared = await uploadPost(buildFormRequest(formAllFamily));
    expect(resShared.status).toBe(201);
    const sharedJson = await resShared.json();
    expect(sharedJson.document.owner_profile_id).toBe(commonProfile.id);
    expect(sharedJson.document.is_shared_with_family).toBe(true);
    expect(sharedJson.document.owner_name).toBe("All Family");
  });

  it("allows individual member to share an uploaded document with all family members", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([PDF_BYTES], "house-deed.pdf", { type: "application/pdf" })
    );
    form.append("shareWithFamily", "true");

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.document.owner_profile_id).toBe(dadProfile.id);
    expect(json.document.is_shared_with_family).toBe(true);
  });

  it("rejects invalid file formats, empty files, and oversized files", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    // Unsupported format
    const badExtForm = new FormData();
    badExtForm.append(
      "file",
      new File([new Uint8Array([1, 2])], "malware.exe", {
        type: "application/octet-stream",
      })
    );
    expect((await uploadPost(buildFormRequest(badExtForm))).status).toBe(400);

    // Empty file
    const emptyForm = new FormData();
    emptyForm.append(
      "file",
      new File([], "empty.pdf", { type: "application/pdf" })
    );
    expect((await uploadPost(buildFormRequest(emptyForm))).status).toBe(400);

    // Oversized file (> 25 MB real payload)
    const oversizedForm = new FormData();
    const bigBytes = new Uint8Array(MAX_FILE_SIZE_BYTES + 1);
    bigBytes.set(PDF_BYTES, 0);
    const bigFile = new File([bigBytes], "huge.pdf", {
      type: "application/pdf",
    });
    oversizedForm.append("file", bigFile);
    expect((await uploadPost(buildFormRequest(oversizedForm))).status).toBe(400);

    // Disguised Windows executable renamed to .pdf
    const exeForm = new FormData();
    exeForm.append(
      "file",
      new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], "payload.pdf", {
        type: "application/pdf",
      })
    );
    expect((await uploadPost(buildFormRequest(exeForm))).status).toBe(400);

    expect(mockDb.storageUpload).not.toHaveBeenCalled();
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("prevents path traversal in filename and gives duplicate filenames unique storage paths", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock();
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form1 = new FormData();
    form1.append(
      "file",
      new File([PDF_BYTES], "../../secret/passport.pdf", {
        type: "application/pdf",
      })
    );
    const res1 = await uploadPost(buildFormRequest(form1));
    expect(res1.status).toBe(201);
    const data1 = await res1.json();
    expect(data1.document.original_filename).toBe("passport.pdf");
    expect(data1.document.storage_path).not.toContain("..");

    const form2 = new FormData();
    form2.append(
      "file",
      new File([PDF_BYTES], "passport.pdf", {
        type: "application/pdf",
      })
    );
    const res2 = await uploadPost(buildFormRequest(form2));
    expect(res2.status).toBe(201);
    const data2 = await res2.json();
    expect(data2.document.storage_path).not.toBe(data1.document.storage_path);
  });

  it("does not insert DB row when Storage upload fails", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock({
      storageError: { message: "Bucket unreachable" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([JPG_BYTES], "receipt.jpg", {
        type: "image/jpeg",
      })
    );

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(502);
    expect(mockDb.docInsert).not.toHaveBeenCalled();
  });

  it("cleans up uploaded storage object for individual account if DB insert fails", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockDb = createUploadSupabaseMock({
      insertError: { message: "DB constraint failure" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const form = new FormData();
    form.append(
      "file",
      new File([JPG_BYTES], "receipt.jpg", {
        type: "image/jpeg",
      })
    );

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(500);
    expect(mockDb.storageUpload).toHaveBeenCalledTimes(1);
    const uploadedPath = mockDb.storageUpload.mock.calls[0][0];
    expect(mockDb.storageRemove).toHaveBeenCalledWith([uploadedPath]);
  });

  it("cleans up orphaned storage object via admin rollback when common family DB insert fails", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockDb = createUploadSupabaseMock({
      targetProfileLookup: momProfile,
      insertError: { message: "DB connection lost" },
    });
    mockCreateServerClient.mockResolvedValue(mockDb.client);

    const adminRemove = vi.fn(async () => ({ error: null }));
    const adminStorageFrom = vi.fn(() => ({ remove: adminRemove }));
    mockCreateAdminClient.mockReturnValue({
      storage: { from: adminStorageFrom },
    });

    const form = new FormData();
    form.append(
      "file",
      new File([DOCX_BYTES], "form.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      })
    );
    form.append("ownerProfileId", momProfile.id);

    const res = await uploadPost(buildFormRequest(form));
    expect(res.status).toBe(500);
    const uploadedPath = mockDb.storageUpload.mock.calls[0][0];
    expect(adminStorageFrom).toHaveBeenCalledWith(STORAGE_BUCKET_NAME);
    expect(adminRemove).toHaveBeenCalledWith([uploadedPath]);
  });
});
