// @vitest-environment node
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  createSupabaseAdminClient: vi.fn(),
}));

import { POST as finalizePost } from "@/app/api/documents/route";
import { POST as prepareUploadUrlPost } from "@/app/api/documents/upload-url/route";
import {
  DELETE as deleteDoc,
  PATCH as renameDoc,
} from "@/app/api/documents/[id]/route";
import { POST as signedUrlPost } from "@/app/api/documents/[id]/signed-url/route";
import type { DocumentRecord, ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-4111-8111-111111111111";

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: familyA,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

function sha256(bytes: Uint8Array): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function createStatefulVaultMock() {
  const storageObjects = new Map<
    string,
    { bytes: Uint8Array; contentType: string }
  >();
  const dbRows = new Map<string, DocumentRecord>();

  const from = vi.fn((table: string) => {
    if (table !== "documents") {
      throw new Error(`Unexpected table: ${table}`);
    }

    return {
      insert: (payload: Omit<DocumentRecord, "created_at" | "updated_at">) => ({
        select: () => ({
          single: async () => {
            const row: DocumentRecord = {
              ...payload,
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-01T10:00:00Z",
            };
            dbRows.set(row.id, row);
            return { data: row, error: null };
          },
        }),
      }),
      select: () => {
        const filters: Record<string, string> = {};
        const chain: Record<string, unknown> = {};
        chain.eq = (col: string, val: string) => {
          filters[col] = val;
          return chain;
        };
        chain.maybeSingle = async () => {
          const row = dbRows.get(filters.id);
          if (!row) return { data: null, error: null };
          if (filters.family_id && row.family_id !== filters.family_id) {
            return { data: null, error: null };
          }
          return { data: row, error: null };
        };
        return chain;
      },
      update: (patch: { display_name: string }) => {
        const filters: Record<string, string> = {};
        const chain: Record<string, unknown> = {};
        chain.eq = (col: string, val: string) => {
          filters[col] = val;
          return chain;
        };
        chain.select = () => ({
          single: async () => {
            const existing = dbRows.get(filters.id);
            if (!existing) return { data: null, error: { message: "Not found" } };
            const updated: DocumentRecord = {
              ...existing,
              display_name: patch.display_name,
              updated_at: "2026-12-01T10:05:00Z",
            };
            dbRows.set(updated.id, updated);
            return { data: updated, error: null };
          },
        });
        return chain;
      },
      delete: () => {
        const filters: Record<string, string> = {};
        let eqCount = 0;
        const chain: Record<string, unknown> = {};
        chain.eq = (col: string, val: string) => {
          filters[col] = val;
          eqCount += 1;
          if (eqCount >= 3) {
            const existing = dbRows.get(filters.id);
            if (
              existing &&
              existing.family_id === filters.family_id &&
              existing.owner_profile_id === filters.owner_profile_id
            ) {
              dbRows.delete(existing.id);
              return Promise.resolve({ error: null, count: 1 });
            }
            return Promise.resolve({ error: null, count: 0 });
          }
          return chain;
        };
        return chain;
      },
    };
  });

  const storage = {
    from: vi.fn((bucketName: string) => {
      void bucketName;
      return {
      createSignedUploadUrl: vi.fn(async (storagePath: string) => ({
        data: {
          signedUrl: `https://storage.example.supabase.co/object/upload/sign/${storagePath}?token=upload-tok`,
          path: storagePath,
          token: "upload-tok",
        },
        error: null,
      })),
      uploadToSignedUrl: vi.fn(
        async (
          storagePath: string,
          _token: string,
          fileBody: Uint8Array,
          opts: { contentType: string }
        ) => {
          storageObjects.set(storagePath, {
            bytes: new Uint8Array(fileBody),
            contentType: opts.contentType,
          });
          return { data: { path: storagePath }, error: null };
        }
      ),
      info: vi.fn(async (storagePath: string) => {
        const obj = storageObjects.get(storagePath);
        if (!obj) return { data: null, error: { message: "NoSuchKey" } };
        return {
          data: {
            name: storagePath,
            size: obj.bytes.byteLength,
            contentType: obj.contentType,
          },
          error: null,
        };
      }),
      createSignedUrl: vi.fn(
        async (
          storagePath: string,
          _ttl: number,
          opts?: { download?: string }
        ) => {
          const obj = storageObjects.get(storagePath);
          if (!obj) return { data: null, error: { message: "Missing object" } };
          const downloadParam = opts?.download
            ? `&download=${encodeURIComponent(opts.download)}`
            : "";
          return {
            data: {
              signedUrl: `https://storage.example.supabase.co/object/sign/${storagePath}?token=test${downloadParam}`,
            },
            error: null,
          };
        }
      ),
      remove: vi.fn(async (paths: string[]) => {
        for (const p of paths) storageObjects.delete(p);
        return { error: null };
      }),
    };
    }),
  };

  return { client: { from, storage }, storageObjects, dbRows };
}

describe("Original file byte-for-byte & metadata preservation lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
    mockRequireAuth.mockResolvedValue({ profile: dadProfile });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("preserves exact file bytes, MIME type, and original filename across upload, rename, and signed download", async () => {
    const vault = createStatefulVaultMock();
    mockCreateServerClient.mockResolvedValue(vault.client);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const match = url.match(/\/object\/sign\/([^?]+)/);
      const storagePath = match?.[1];
      const obj = storagePath ? vault.storageObjects.get(storagePath) : undefined;
      if (!obj) {
        return new Response("Not Found", { status: 404 });
      }
      const rangeHeader =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Range ??
            (init.headers as Record<string, string>).range
          : undefined;
      let slice = obj.bytes;
      if (rangeHeader === "bytes=0-1023") {
        slice = obj.bytes.subarray(0, 1024);
      }
      return new Response(new Uint8Array(slice), { status: 206 });
    });

    // High-entropy binary payload (5.26 MB) with JPG header (no compression/alteration permitted)
    const originalBytes = new Uint8Array(5_515_510);
    originalBytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
    for (let i = 6; i < originalBytes.length; i += 1) {
      originalBytes[i] = (i * 37 + 13) % 256;
    }
    const originalDigest = sha256(originalBytes);

    const prepareRes = await prepareUploadUrlPost(
      new Request("http://localhost/api/documents/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: "Original Scan (High-Res).jpg",
          mimeType: "image/jpeg",
          fileSize: originalBytes.byteLength,
        }),
      })
    );
    expect(prepareRes.status).toBe(200);
    const prepared = await prepareRes.json();

    // Simulated browser uploadToSignedUrl directly to Storage
    const bucket = vault.client.storage.from("family-documents");
    const uploadResult = await bucket.uploadToSignedUrl(
      prepared.storagePath,
      prepared.token,
      originalBytes,
      { contentType: prepared.mimeType }
    );
    expect(uploadResult.error).toBeNull();

    const uploadRes = await finalizePost(
      new Request("http://localhost/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: prepared.documentId,
          storagePath: prepared.storagePath,
          originalFilename: "Original Scan (High-Res).jpg",
          mimeType: prepared.mimeType,
          fileSize: originalBytes.byteLength,
        }),
      })
    );
    expect(uploadRes.status).toBe(201);
    const { document } = (await uploadRes.json()) as {
      document: DocumentRecord;
    };

    // Rename display_name; original_filename, mime_type, file_size, and bytes must remain unchanged
    const renameRes = await renameDoc(
      new Request(`http://localhost/api/documents/${document.id}`, {
        method: "PATCH",
        body: JSON.stringify({ displayName: "Dad Passport Scan" }),
      }),
      { params: Promise.resolve({ id: document.id }) }
    );
    expect(renameRes.status).toBe(200);
    const renamedPayload = (await renameRes.json()) as {
      document: DocumentRecord;
    };
    expect(renamedPayload.document.display_name).toBe("Dad Passport Scan");
    expect(renamedPayload.document.original_filename).toBe(
      "Original Scan (High-Res).jpg"
    );
    expect(renamedPayload.document.mime_type).toBe("image/jpeg");
    expect(renamedPayload.document.file_size).toBe(originalBytes.byteLength);

    // Request signed download URL and verify exact stored bytes + renamed download filename with preserved extension
    const signedRes = await signedUrlPost(
      new Request(`http://localhost/api/documents/${document.id}/signed-url`, {
        method: "POST",
        body: JSON.stringify({ mode: "download" }),
      }),
      { params: Promise.resolve({ id: document.id }) }
    );
    expect(signedRes.status).toBe(200);
    const signedData = await signedRes.json();
    expect(signedData.filename).toBe("Dad Passport Scan.jpg");
    expect(signedData.url).toContain(
      encodeURIComponent("Dad Passport Scan.jpg")
    );

    const stored = vault.storageObjects.get(document.storage_path);
    expect(stored).toBeDefined();
    expect(stored?.contentType).toBe("image/jpeg");
    expect(sha256(stored!.bytes)).toBe(originalDigest);

    // Delete cleans up both DB row and storage object
    const deleteRes = await deleteDoc(
      new Request(`http://localhost/api/documents/${document.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: document.id }) }
    );
    expect(deleteRes.status).toBe(200);
    expect(vault.dbRows.size).toBe(0);
    expect(vault.storageObjects.size).toBe(0);
  });
});
