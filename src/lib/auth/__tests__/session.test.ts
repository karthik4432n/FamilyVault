import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

import {
  getAccessibleFamilyMembers,
  getAuthenticatedContext,
} from "@/lib/auth/session";
import { sanitizeRedirectPath } from "@/lib/validation/auth";
import type { ProfileRecord } from "@/types/database";

describe("Auth session context helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns unauthenticated when auth.getUser returns no user", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await getAuthenticatedContext();
    expect(result).toEqual({ status: "unauthenticated" });
  });

  it("returns missing_profile when authenticated user has no profile row", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "auth-1" } },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    });

    const result = await getAuthenticatedContext();
    expect(result.status).toBe("missing_profile");
  });

  it("returns authenticated context when user, profile, and family exist", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "auth-dad" } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "prof-dad",
                  auth_user_id: "auth-dad",
                  family_id: "fam-1",
                  full_name: "Dad",
                  role: "individual",
                  created_at: "2026-01-01T00:00:00Z",
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: "fam-1",
                name: "Our Family Vault",
                created_at: "2026-01-01T00:00:00Z",
              },
              error: null,
            }),
          }),
        }),
      };
    });

    const result = await getAuthenticatedContext();
    expect(result.status).toBe("authenticated");
    if (result.status === "authenticated") {
      expect(result.profile.full_name).toBe("Dad");
      expect(result.family.name).toBe("Our Family Vault");
    }
  });

  it("scopes getAccessibleFamilyMembers strictly by role", async () => {
    const individualProfile: ProfileRecord = {
      id: "prof-dad",
      auth_user_id: "auth-dad",
      family_id: "fam-1",
      full_name: "Dad",
      role: "individual",
      created_at: "2026-01-01T00:00:00Z",
    };

    const individualMembers =
      await getAccessibleFamilyMembers(individualProfile);
    expect(individualMembers).toEqual([individualProfile]);
    expect(mockFrom).not.toHaveBeenCalled();

    const familyProfile: ProfileRecord = {
      ...individualProfile,
      id: "prof-fam",
      role: "family",
      full_name: "Family Account",
    };

    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: async () => ({
              data: [individualProfile],
              error: null,
            }),
          }),
        }),
      }),
    });

    const familyMembers = await getAccessibleFamilyMembers(familyProfile);
    expect(familyMembers).toHaveLength(1);
    expect(familyMembers[0].full_name).toBe("Dad");

    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: async () => ({
              data: null,
              error: { message: "relation public.profiles permission denied" },
            }),
          }),
        }),
      }),
    });

    await expect(getAccessibleFamilyMembers(familyProfile)).rejects.toThrow(
      "Unable to load family members."
    );
  });

  it("sanitizes post-login redirect paths against open redirects", () => {
    expect(sanitizeRedirectPath("/documents?member=123")).toBe(
      "/documents?member=123"
    );
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
  });
});
