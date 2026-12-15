import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockIsConfigured = vi.fn();
const mockRequirePageContext = vi.fn();
const mockCreateBatchSignedUrls = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => mockIsConfigured(),
}));

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    requireAuthenticatedPageContext: () => mockRequirePageContext(),
  };
});

vi.mock("@/lib/storage/batch-signed-urls", () => ({
  createBatchPreviewSignedUrls: (...args: unknown[]) =>
    mockCreateBatchSignedUrls(...args),
}));

import { getWorkspaceViewState } from "@/lib/workspace-state";
import type { FamilyRecord, ProfileRecord } from "@/types/database";

const family: FamilyRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Our Family Vault",
  created_at: "2026-01-01T00:00:00Z",
};

const familyProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
  auth_user_id: "auth-family",
  family_id: family.id,
  full_name: "Family Account",
  role: "family",
  created_at: "2026-01-01T00:00:00Z",
};

const dadProfile: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  auth_user_id: "auth-dad",
  family_id: family.id,
  full_name: "Dad",
  role: "individual",
  created_at: "2026-01-01T00:00:00Z",
};

function mockSupabaseClient(opts: {
  membersResult: { data: ProfileRecord[] | null; error: { message: string } | null };
  documentsResult: { data: unknown[] | null; error: { message: string } | null };
}) {
  return {
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: async () => opts.membersResult,
              }),
            }),
          }),
        };
      }
      if (table === "documents") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => opts.documentsResult,
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
}

describe("getWorkspaceViewState error and empty-vault handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured.mockReturnValue(true);
    mockCreateBatchSignedUrls.mockResolvedValue({});
  });

  it("throws a safe error without leaking raw DB details when documents query fails", async () => {
    mockRequirePageContext.mockResolvedValue({
      status: "authenticated",
      user: { id: "auth-family" },
      profile: familyProfile,
      family,
      supabase: mockSupabaseClient({
        membersResult: { data: [dadProfile], error: null },
        documentsResult: {
          data: null,
          error: { message: "pg_hba connection timeout internal host 10.0.0.5" },
        },
      }),
    });

    await expect(getWorkspaceViewState()).rejects.toThrow(
      "Couldn't load FamilyVault. Please check your connection and try again."
    );
  });

  it("throws a safe error when family members query fails instead of silently hiding filters", async () => {
    mockRequirePageContext.mockResolvedValue({
      status: "authenticated",
      user: { id: "auth-family" },
      profile: familyProfile,
      family,
      supabase: mockSupabaseClient({
        membersResult: {
          data: null,
          error: { message: "upstream postgres failure 5432" },
        },
        documentsResult: { data: [], error: null },
      }),
    });

    await expect(getWorkspaceViewState()).rejects.toThrow(
      "Unable to load family members."
    );
  });

  it("returns empty documents state cleanly when vault query succeeds with zero rows", async () => {
    mockRequirePageContext.mockResolvedValue({
      status: "authenticated",
      user: { id: "auth-family" },
      profile: familyProfile,
      family,
      supabase: mockSupabaseClient({
        membersResult: { data: [dadProfile], error: null },
        documentsResult: { data: [], error: null },
      }),
    });

    const state = await getWorkspaceViewState();
    expect(state.isPreviewMode).toBe(false);
    expect(state.documents).toEqual([]);
    expect(state.familyMembers).toEqual([dadProfile]);
    expect(state.initialThumbnailUrls).toEqual({});
  });

  it("only batch-signs thumbnails for the initial rendered page slice instead of all documents", async () => {
    const thirtyImages = Array.from({ length: 30 }, (_, idx) => ({
      id: `dddddddd-dddd-4ddd-8ddd-${String(idx + 1).padStart(12, "0")}`,
      family_id: family.id,
      owner_profile_id: dadProfile.id,
      uploaded_by: dadProfile.id,
      original_filename: `photo-${idx + 1}.jpg`,
      display_name: `Photo ${idx + 1}`,
      storage_path: `${family.id}/${dadProfile.id}/doc-${idx + 1}/photo.jpg`,
      mime_type: "image/jpeg",
      file_size: 1024,
      is_shared_with_family: false,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    }));

    mockRequirePageContext.mockResolvedValue({
      status: "authenticated",
      user: { id: "auth-family" },
      profile: familyProfile,
      family,
      supabase: mockSupabaseClient({
        membersResult: { data: [dadProfile], error: null },
        documentsResult: { data: thirtyImages, error: null },
      }),
    });

    const state = await getWorkspaceViewState();
    expect(state.documents).toHaveLength(30);
    expect(mockCreateBatchSignedUrls).toHaveBeenCalledTimes(1);
    const passedDocs = mockCreateBatchSignedUrls.mock.calls[0][1] as Array<{
      id: string;
    }>;
    expect(passedDocs).toHaveLength(24);
    expect(passedDocs.map((d) => d.id)).toEqual(
      thirtyImages.slice(0, 24).map((d) => d.id)
    );
  });
});
