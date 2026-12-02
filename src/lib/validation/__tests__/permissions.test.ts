import { describe, expect, it } from "vitest";
import {
  canDeleteDocument,
  canRenameDocument,
  canUploadForOwner,
  canViewDocument,
} from "@/lib/validation/documents";
import type { DocumentRecord, ProfileRecord } from "@/types/database";

const familyA = "11111111-1111-1111-1111-111111111111";
const familyB = "22222222-2222-2222-2222-222222222222";

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: familyA,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const momProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2",
  auth_user_id: "auth-mom",
  family_id: familyA,
  full_name: "Mom",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const commonFamilyProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9",
  auth_user_id: "auth-family",
  family_id: familyA,
  full_name: "Family Account",
  role: "family",
  created_at: "2026-01-01T00:00:00Z",
};

const otherFamilyUser: ProfileRecord = {
  id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1",
  auth_user_id: "auth-other",
  family_id: familyB,
  full_name: "Other Family Member",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

const dadDoc: Pick<DocumentRecord, "family_id" | "owner_profile_id"> = {
  family_id: familyA,
  owner_profile_id: dadProfile.id,
};

const momDoc: Pick<DocumentRecord, "family_id" | "owner_profile_id"> = {
  family_id: familyA,
  owner_profile_id: momProfile.id,
};

describe("Individual account authorization", () => {
  it("allows individual member to view, rename, upload, and delete only their own documents", () => {
    expect(canViewDocument(dadProfile, dadDoc)).toBe(true);
    expect(canRenameDocument(dadProfile, dadDoc)).toBe(true);
    expect(canDeleteDocument(dadProfile, dadDoc)).toBe(true);
    expect(canUploadForOwner(dadProfile, dadProfile)).toBe(true);
  });

  it("blocks individual member from accessing, renaming, uploading for, or deleting another member's documents", () => {
    expect(canViewDocument(dadProfile, momDoc)).toBe(false);
    expect(canRenameDocument(dadProfile, momDoc)).toBe(false);
    expect(canDeleteDocument(dadProfile, momDoc)).toBe(false);
    expect(canUploadForOwner(dadProfile, momProfile)).toBe(false);
  });

  it("isolates across different families", () => {
    expect(canViewDocument(otherFamilyUser, dadDoc)).toBe(false);
    expect(canDeleteDocument(otherFamilyUser, dadDoc)).toBe(false);
  });
});

describe("Common family account authorization", () => {
  it("allows common family account to view, rename, and upload for any member in the same family", () => {
    expect(canViewDocument(commonFamilyProfile, dadDoc)).toBe(true);
    expect(canViewDocument(commonFamilyProfile, momDoc)).toBe(true);
    expect(canRenameDocument(commonFamilyProfile, dadDoc)).toBe(true);
    expect(canRenameDocument(commonFamilyProfile, momDoc)).toBe(true);
    expect(canUploadForOwner(commonFamilyProfile, dadProfile)).toBe(true);
    expect(canUploadForOwner(commonFamilyProfile, momProfile)).toBe(true);
  });

  it("strictly forbids common family account from deleting any document", () => {
    expect(canDeleteDocument(commonFamilyProfile, dadDoc)).toBe(false);
    expect(canDeleteDocument(commonFamilyProfile, momDoc)).toBe(false);
  });

  it("blocks common family account from accessing or uploading for another family", () => {
    expect(
      canViewDocument(commonFamilyProfile, {
        family_id: familyB,
        owner_profile_id: otherFamilyUser.id,
      })
    ).toBe(false);
    expect(canUploadForOwner(commonFamilyProfile, otherFamilyUser)).toBe(false);
    expect(canUploadForOwner(commonFamilyProfile, commonFamilyProfile)).toBe(
      false
    );
    expect(
      canUploadForOwner(commonFamilyProfile, commonFamilyProfile, true)
    ).toBe(true);
  });

  it("allows family members to view shared family documents without granting rename/delete over others' docs", () => {
    const sharedDoc = {
      family_id: familyA,
      owner_profile_id: dadProfile.id,
      is_shared_with_family: true,
    };

    expect(canViewDocument(momProfile, sharedDoc)).toBe(true);
    expect(canRenameDocument(momProfile, sharedDoc)).toBe(false);
    expect(canDeleteDocument(momProfile, sharedDoc)).toBe(false);
    expect(canViewDocument(otherFamilyUser, sharedDoc)).toBe(false);
  });
});
