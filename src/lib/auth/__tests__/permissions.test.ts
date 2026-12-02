import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetAccessibleFamilyMembers = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {
    statusCode = 401;
  },
  getAccessibleFamilyMembers: (...args: unknown[]) =>
    mockGetAccessibleFamilyMembers(...args),
}));

import {
  authorizeDocumentAction,
  ForbiddenError,
  listAuthorizedDocuments,
  NotFoundError,
  resolveAuthorizedUploadOwner,
  ValidationError,
} from "@/lib/auth/permissions";
import type { DocumentRecord, ProfileRecord } from "@/types/database";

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

const docId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

const dadDoc: DocumentRecord = {
  id: docId,
  family_id: familyA,
  owner_profile_id: dadProfile.id,
  uploaded_by: dadProfile.id,
  original_filename: "passport.pdf",
  display_name: "Dad Passport",
  storage_path: `${familyA}/${dadProfile.id}/${docId}/passport.pdf`,
  mime_type: "application/pdf",
  file_size: 1024,
  is_shared_with_family: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function createSupabaseMock(maybeSingleResult: unknown, listResult: unknown = []) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.order = vi.fn(async () => ({ data: listResult, error: null }));
  chain.maybeSingle = vi.fn(async () => ({
    data: maybeSingleResult,
    error: null,
  }));

  return {
    from: vi.fn(() => chain),
  } as never;
}

describe("Server-side permissions & ownership validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("resolveAuthorizedUploadOwner", () => {
    it("automatically assigns individual uploads to actor profile", async () => {
      const supabase = createSupabaseMock(null);
      const res = await resolveAuthorizedUploadOwner({
        supabase,
        actor: dadProfile,
        requestedOwnerProfileId: undefined,
      });

      expect(res).toEqual({
        ownerProfileId: dadProfile.id,
        ownerName: "Dad",
        isSharedWithFamily: false,
      });
    });

    it("rejects individual account attempting to spoof another owner_profile_id", async () => {
      const supabase = createSupabaseMock(null);
      await expect(
        resolveAuthorizedUploadOwner({
          supabase,
          actor: dadProfile,
          requestedOwnerProfileId: momProfile.id,
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("requires a valid member selection for common family account", async () => {
      const supabase = createSupabaseMock(null);
      await expect(
        resolveAuthorizedUploadOwner({
          supabase,
          actor: commonProfile,
          requestedOwnerProfileId: "",
        })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("rejects common family account selecting a profile from another family", async () => {
      const supabase = createSupabaseMock(null);
      await expect(
        resolveAuthorizedUploadOwner({
          supabase,
          actor: commonProfile,
          requestedOwnerProfileId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("allows common family account to assign upload to a member in the same family", async () => {
      const supabase = createSupabaseMock(momProfile);
      const res = await resolveAuthorizedUploadOwner({
        supabase,
        actor: commonProfile,
        requestedOwnerProfileId: momProfile.id,
      });

      expect(res).toEqual({
        ownerProfileId: momProfile.id,
        ownerName: "Mom",
        isSharedWithFamily: false,
      });
    });

    it("allows common family account to assign upload to all family members as shared", async () => {
      const supabase = createSupabaseMock(null);
      const res = await resolveAuthorizedUploadOwner({
        supabase,
        actor: commonProfile,
        requestedOwnerProfileId: "all_family",
      });

      expect(res).toEqual({
        ownerProfileId: commonProfile.id,
        ownerName: "All Family",
        isSharedWithFamily: true,
      });
    });
  });

  describe("authorizeDocumentAction", () => {
    it("immediately blocks common family account from deleting before DB lookup", async () => {
      const supabase = createSupabaseMock(dadDoc);

      await expect(
        authorizeDocumentAction({
          supabase,
          actor: commonProfile,
          documentId: docId,
          action: "delete",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);

      expect((supabase as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
    });

    it("blocks invalid document UUIDs with ValidationError", async () => {
      const supabase = createSupabaseMock(null);
      await expect(
        authorizeDocumentAction({
          supabase,
          actor: dadProfile,
          documentId: "not-a-uuid",
          action: "view",
        })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("returns NotFoundError when RLS hides another member's or other family's document", async () => {
      const supabase = createSupabaseMock(null);
      await expect(
        authorizeDocumentAction({
          supabase,
          actor: momProfile,
          documentId: docId,
          action: "view",
        })
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("rejects tampered storage_path outside family/owner/document scope", async () => {
      const tamperedDoc: DocumentRecord = {
        ...dadDoc,
        storage_path: `${familyB}/other/other/secret.pdf`,
      };
      const supabase = createSupabaseMock(tamperedDoc);

      await expect(
        authorizeDocumentAction({
          supabase,
          actor: dadProfile,
          documentId: docId,
          action: "download",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("listAuthorizedDocuments", () => {
    it("rejects individual account filtering by another member's ownerProfileId", async () => {
      const supabase = createSupabaseMock(null, []);
      await expect(
        listAuthorizedDocuments({
          supabase,
          actor: dadProfile,
          ownerProfileId: momProfile.id,
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects common family account filtering by an out-of-family ownerProfileId", async () => {
      mockGetAccessibleFamilyMembers.mockResolvedValue([dadProfile, momProfile]);
      const supabase = createSupabaseMock(null, []);

      await expect(
        listAuthorizedDocuments({
          supabase,
          actor: commonProfile,
          ownerProfileId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});
