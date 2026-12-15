import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireAuth = vi.fn();
const mockGetMembers = vi.fn();
const mockIsConfigured = vi.fn();
const mockStorageRemove = vi.fn();
const mockCreateServerClient = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => mockIsConfigured(),
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {
    statusCode = 401;
  },
  requireAuthenticatedApiContext: () => mockRequireAuth(),
  getAccessibleFamilyMembers: (...args: unknown[]) => mockGetMembers(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => mockCreateServerClient(),
}));

import { GET as listDocsGet } from "@/app/api/documents/route";
import {
  DELETE as docDelete,
  GET as docGet,
  PATCH as docPatch,
} from "@/app/api/documents/[id]/route";
import { GET as membersGet } from "@/app/api/families/members/route";
import { UnauthorizedError } from "@/lib/auth/session";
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

const dadDoc: DocumentRecord = {
  id: docId,
  family_id: familyA,
  owner_profile_id: dadProfile.id,
  uploaded_by: dadProfile.id,
  original_filename: "passport.pdf",
  display_name: "Dad Passport",
  storage_path: `${familyA}/${dadProfile.id}/${docId}/passport.pdf`,
  mime_type: "application/pdf",
  file_size: 2048,
  is_shared_with_family: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function buildMockSupabase(opts: {
  maybeSingleDoc?: DocumentRecord | null;
  updatedDoc?: DocumentRecord | null;
  updateError?: { message: string; code?: string } | null;
  deleteCount?: number;
  deleteError?: { message: string } | null;
  listDocs?: DocumentRecord[];
}) {
  const selectChain: Record<string, unknown> = {};
  selectChain.eq = vi.fn(() => selectChain);
  selectChain.order = vi.fn(async () => ({
    data: opts.listDocs ?? [],
    error: null,
  }));
  selectChain.maybeSingle = vi.fn(async () => ({
    data: opts.maybeSingleDoc ?? null,
    error: null,
  }));
  selectChain.single = vi.fn(async () => ({
    data: opts.updatedDoc ?? null,
    error: opts.updateError ?? null,
  }));

  const updateChain: Record<string, unknown> = {};
  updateChain.eq = vi.fn(() => updateChain);
  updateChain.select = vi.fn(() => selectChain);

  const deleteEqChain: Record<string, unknown> = {};
  let eqCalls = 0;
  deleteEqChain.eq = vi.fn(() => {
    eqCalls += 1;
    if (eqCalls >= 3) {
      return Promise.resolve({
        error: opts.deleteError ?? null,
        count: opts.deleteCount ?? 0,
      });
    }
    return deleteEqChain;
  });

  const from = vi.fn(() => ({
    select: vi.fn(() => selectChain),
    update: vi.fn(() => updateChain),
    delete: vi.fn(() => deleteEqChain),
  }));

  return {
    from,
    storage: {
      from: vi.fn(() => ({
        remove: mockStorageRemove,
      })),
    },
  };
}

describe("Permission-enforced Document & Member API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
    mockStorageRemove.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated direct API calls with 401", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError("Please sign in."));

    const resList = await listDocsGet(new Request("http://localhost/api/documents"));
    const resDel = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    const resMembers = await membersGet();

    expect(resList.status).toBe(401);
    expect(resDel.status).toBe(401);
    expect(resMembers.status).toBe(401);
  });

  it("blocks common family account from deleting via direct DELETE API call (403)", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const mockClient = buildMockSupabase({ maybeSingleDoc: dadDoc, deleteCount: 1 });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain("Common family accounts cannot delete");
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("allows common family account to rename any family document via PATCH", async () => {
    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    const renamed = { ...dadDoc, display_name: "Updated Dad Passport" };
    const mockClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      updatedDoc: renamed,
    });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await docPatch(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "Updated Dad Passport" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.document.display_name).toBe("Updated Dad Passport");
  });

  it("blocks individual member from viewing, renaming, or deleting another member's document", async () => {
    mockRequireAuth.mockResolvedValue({ profile: momProfile });
    const mockClient = buildMockSupabase({ maybeSingleDoc: null });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const resView = await docGet(
      new Request(`http://localhost/api/documents/${docId}`),
      { params: Promise.resolve({ id: docId }) }
    );
    const resPatch = await docPatch(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "Tamper" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    const resDel = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(resView.status).toBe(404);
    expect(resPatch.status).toBe(404);
    expect(resDel.status).toBe(404);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("allows individual member to delete their own document and cleans up private storage", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      deleteCount: 1,
    });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, deleted: true, deletedId: docId });
    expect(mockStorageRemove).toHaveBeenCalledTimes(1);
    expect(mockStorageRemove).toHaveBeenCalledWith([dadDoc.storage_path]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/documents");
  });

  it("retries Storage removal once and returns 200 with storageCleanupPending + revalidatePath when Storage fails twice", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      deleteCount: 1,
    });
    mockCreateServerClient.mockResolvedValue(mockClient);
    mockStorageRemove
      .mockResolvedValueOnce({ error: { message: "Storage timeout 1" } })
      .mockResolvedValueOnce({ error: { message: "Storage timeout 2" } });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      deleted: true,
      deletedId: docId,
      storageCleanupPending: true,
    });
    expect(mockStorageRemove).toHaveBeenCalledTimes(2);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/documents");
    expect(warnSpy).toHaveBeenCalledWith(
      "Storage cleanup pending after document deletion:",
      docId
    );
  });

  it("returns error and skips Storage removal and revalidatePath when DB delete fails", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      deleteError: { message: "DB error" },
      deleteCount: 0,
    });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await docDelete(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(403);
    expect(mockStorageRemove).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("blocks individual member from querying another member's documents via query param", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockClient = buildMockSupabase({ listDocs: [] });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await listDocsGet(
      new Request(
        `http://localhost/api/documents?ownerProfileId=${momProfile.id}`
      )
    );

    expect(res.status).toBe(403);
  });

  it("scopes /api/families/members strictly by account role", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    mockGetMembers.mockResolvedValue([dadProfile]);

    const resInd = await membersGet();
    expect(resInd.status).toBe(200);
    expect(await resInd.json()).toEqual({
      members: [{ id: dadProfile.id, full_name: "Dad", role: "individual" }],
    });

    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    mockGetMembers.mockResolvedValue([dadProfile, momProfile]);

    const resFam = await membersGet();
    expect(resFam.status).toBe(200);
    expect((await resFam.json()).members).toHaveLength(2);
  });

  it("filters GET /api/documents by search query (filename, display name, member name) and fileType", async () => {
    const momDoc: DocumentRecord = {
      ...dadDoc,
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
      owner_profile_id: momProfile.id,
      original_filename: "Mom_Tax_2026.xlsx",
      display_name: "Annual Return",
      mime_type:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };

    mockRequireAuth.mockResolvedValue({ profile: commonProfile });
    mockGetMembers.mockResolvedValue([dadProfile, momProfile]);
    const mockClient = buildMockSupabase({ listDocs: [dadDoc, momDoc] });
    mockCreateServerClient.mockResolvedValue(mockClient);

    // Search by member name + spreadsheet filter
    const res = await listDocsGet(
      new Request("http://localhost/api/documents?query=mom&fileType=excel")
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.documents).toHaveLength(1);
    expect(data.documents[0].display_name).toBe("Annual Return");
  });

  it("rejects empty or whitespace-only rename displayName with 400", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
    const mockClient = buildMockSupabase({ maybeSingleDoc: dadDoc });
    mockCreateServerClient.mockResolvedValue(mockClient);

    const res = await docPatch(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "   " }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    expect(res.status).toBe(400);
  });

  it("returns 403 for RLS permission denial on PATCH and 502 for transient DB errors", async () => {
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });

    const rlsDeniedClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      updateError: {
        code: "42501",
        message: "new row violates row-level security policy",
      },
    });
    mockCreateServerClient.mockResolvedValue(rlsDeniedClient);

    const resDenied = await docPatch(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "New Name" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(resDenied.status).toBe(403);

    const transientDbClient = buildMockSupabase({
      maybeSingleDoc: dadDoc,
      updateError: {
        code: "08006",
        message: "connection failure to upstream postgres 10.0.0.5",
      },
    });
    mockCreateServerClient.mockResolvedValue(transientDbClient);

    const resTransient = await docPatch(
      new Request(`http://localhost/api/documents/${docId}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "New Name" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(resTransient.status).toBe(502);
    const body = await resTransient.json();
    expect(body.error).toBe("Unable to rename document. Please try again.");
  });
});
