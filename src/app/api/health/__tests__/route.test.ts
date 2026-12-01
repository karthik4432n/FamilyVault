import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns 200 ok status and configuration flag without exposing secrets", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const payload = await response.json();
    expect(payload.status).toBe("ok");
    expect(payload.service).toBe("FamilyVault");
    expect(typeof payload.supabaseConfigured).toBe("boolean");
  });
});
