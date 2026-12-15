import { beforeEach, describe, expect, it, vi } from "vitest";

const mockIsConfigured = vi.fn();
const mockCreateAdminClient = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => mockIsConfigured(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => mockCreateAdminClient(),
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 ok with no-store headers when Supabase is not configured", async () => {
    mockIsConfigured.mockReturnValue(false);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, private");

    const payload = await response.json();
    expect(payload).toEqual({
      status: "ok",
      service: "FamilyVault",
      supabaseConfigured: false,
      database: "unconfigured",
    });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("runs a lightweight head DB probe and returns 200 ok when healthy", async () => {
    mockIsConfigured.mockReturnValue(true);
    const limitMock = vi.fn(async () => ({ error: null }));
    const selectMock = vi.fn(() => ({ limit: limitMock }));
    const fromMock = vi.fn(() => ({ select: selectMock }));
    mockCreateAdminClient.mockReturnValue({ from: fromMock });

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, private");

    expect(fromMock).toHaveBeenCalledWith("families");
    expect(selectMock).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(await response.json()).toEqual({
      status: "ok",
      service: "FamilyVault",
      supabaseConfigured: true,
      database: "ok",
    });
  });

  it("returns 503 degraded without leaking error details when DB probe fails", async () => {
    mockIsConfigured.mockReturnValue(true);
    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          limit: async () => ({
            error: { message: "password authentication failed for postgres host 10.0.0.2" },
          }),
        }),
      }),
    });

    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store, private");

    const text = await response.text();
    expect(text).not.toContain("password");
    expect(text).not.toContain("10.0.0.2");
    expect(JSON.parse(text)).toEqual({
      status: "degraded",
      service: "FamilyVault",
      supabaseConfigured: true,
      database: "error",
    });
  });
});
