import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockGetUser = vi.fn();
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockFrom = vi.fn(() => ({ select: mockSelect }));

const mockIsConfigured = vi.fn();
const mockGetAuthenticatedContext = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => mockIsConfigured(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {
    statusCode = 401;
  },
  getAccessibleFamilyMembers: vi.fn(async () => []),
  getAuthenticatedContext: () => mockGetAuthenticatedContext(),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { clearAllRateLimitsForTests } from "@/lib/security/request-guards";

describe("Auth API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAllRateLimitsForTests();
    mockIsConfigured.mockReturnValue(true);
  });

  describe("POST /api/auth/login", () => {
    it("returns 503 when Supabase is not configured", async () => {
      mockIsConfigured.mockReturnValue(false);

      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: "dad@example.com", password: "secret" }),
        })
      );

      expect(res.status).toBe(503);
    });

    it("returns 400 on invalid email or empty password", async () => {
      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: "not-an-email", password: "" }),
        })
      );

      expect(res.status).toBe(400);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("returns 401 on invalid credentials", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { user: null },
        error: { message: "Invalid login credentials" },
      });

      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: "dad@example.com",
            password: "wrong-password",
          }),
        })
      );

      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error).toContain("Invalid email or password");
    });

    it("signs out and returns 403 when user has no provisioned family profile", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { user: { id: "auth-123" } },
        error: null,
      });
      mockMaybeSingle.mockResolvedValue({ data: null, error: null });

      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: "orphan@example.com",
            password: "password123",
          }),
        })
      );

      expect(res.status).toBe(403);
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });

    it("returns 200 with safe redirectTo on valid login and blocks open redirects", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { user: { id: "auth-dad" } },
        error: null,
      });
      mockMaybeSingle.mockResolvedValue({
        data: { id: "prof-dad", full_name: "Dad", role: "individual" },
        error: null,
      });

      const res = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: "dad@example.com",
            password: "password123",
            next: "//evil.example.com",
          }),
        })
      );

      expect(res.status).toBe(200);
      const payload = await res.json();
      expect(payload.ok).toBe(true);
      expect(payload.redirectTo).toBe("/");
      expect(payload.profile.full_name).toBe("Dad");
    });
  });

  describe("POST /api/auth/logout", () => {
    it("signs out and returns JSON when requested", async () => {
      const res = await logoutPost(
        new Request("http://localhost/api/auth/logout", {
          method: "POST",
          headers: { accept: "application/json" },
        })
      );

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    });

    it("signs out and redirects form posts to /login", async () => {
      const res = await logoutPost(
        new Request("http://localhost/api/auth/logout", {
          method: "POST",
        })
      );

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost/login");
    });
  });

  describe("GET /api/auth/me", () => {
    it("returns 401 when unauthenticated", async () => {
      mockGetAuthenticatedContext.mockResolvedValue({
        status: "unauthenticated",
      });

      const res = await meGet();
      expect(res.status).toBe(401);
    });

    it("returns 200 with profile and family when authenticated", async () => {
      mockGetAuthenticatedContext.mockResolvedValue({
        status: "authenticated",
        user: { id: "auth-dad" },
        profile: {
          id: "prof-dad",
          auth_user_id: "auth-dad",
          family_id: "fam-1",
          full_name: "Dad",
          role: "individual",
          created_at: "2026-01-01T00:00:00Z",
        },
        family: {
          id: "fam-1",
          name: "Our Family Vault",
          created_at: "2026-01-01T00:00:00Z",
        },
      });

      const res = await meGet();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.profile.full_name).toBe("Dad");
      expect(data.family.name).toBe("Our Family Vault");
    });
  });

  describe("Security defenses on Auth routes", () => {
    it("blocks cross-origin POST /api/auth/login and logout with 403", async () => {
      const loginRes = await loginPost(
        new Request("https://familyvault.app/api/auth/login", {
          method: "POST",
          headers: {
            origin: "https://evil.example.com",
            host: "familyvault.app",
          },
          body: JSON.stringify({ email: "dad@example.com", password: "secret" }),
        })
      );
      expect(loginRes.status).toBe(403);

      const logoutRes = await logoutPost(
        new Request("https://familyvault.app/api/auth/logout", {
          method: "POST",
          headers: {
            origin: "https://evil.example.com",
            host: "familyvault.app",
          },
        })
      );
      expect(logoutRes.status).toBe(403);
    });

    it("rate limits repeated failed login attempts with 429", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { user: null },
        error: { message: "Invalid login credentials" },
      });

      for (let i = 0; i < 10; i += 1) {
        const res = await loginPost(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "x-forwarded-for": "203.0.113.5" },
            body: JSON.stringify({
              email: "dad@example.com",
              password: "wrong",
            }),
          })
        );
        expect(res.status).toBe(401);
      }

      const blockedRes = await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.5" },
          body: JSON.stringify({
            email: "dad@example.com",
            password: "wrong",
          }),
        })
      );
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.headers.get("retry-after")).toBeTruthy();
    });
  });
});
