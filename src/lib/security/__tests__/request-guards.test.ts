// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/permissions";
import {
  assertSameOrigin,
  checkLoginRateLimit,
  clearAllRateLimitsForTests,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
} from "@/lib/security/request-guards";

describe("Request security guards", () => {
  beforeEach(() => {
    clearAllRateLimitsForTests();
  });

  describe("assertSameOrigin", () => {
    it("allows requests without an Origin header when Sec-Fetch-Site is absent, same-origin, or none", () => {
      const noHeadersReq = new Request("https://familyvault.app/api/documents", {
        method: "POST",
      });
      const sameOriginReq = new Request("https://familyvault.app/api/documents", {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin" },
      });
      const directNavReq = new Request("https://familyvault.app/api/documents", {
        method: "POST",
        headers: { "sec-fetch-site": "none" },
      });

      expect(() => assertSameOrigin(noHeadersReq)).not.toThrow();
      expect(() => assertSameOrigin(sameOriginReq)).not.toThrow();
      expect(() => assertSameOrigin(directNavReq)).not.toThrow();
    });

    it("blocks requests without an Origin header when Sec-Fetch-Site is cross-site", () => {
      const crossSiteReq = new Request("https://familyvault.app/api/documents", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site" },
      });

      expect(() => assertSameOrigin(crossSiteReq)).toThrow(ForbiddenError);
    });

    it("allows same-origin requests matching Host or x-forwarded-host", () => {
      const req = new Request("http://127.0.0.1:3000/api/documents", {
        method: "POST",
        headers: {
          origin: "https://vault.example.com",
          "x-forwarded-host": "vault.example.com",
        },
      });
      expect(() => assertSameOrigin(req)).not.toThrow();
    });

    it("blocks cross-origin mutation requests with ForbiddenError", () => {
      const req = new Request("https://familyvault.app/api/documents", {
        method: "POST",
        headers: {
          origin: "https://evil.example.com",
          host: "familyvault.app",
        },
      });
      expect(() => assertSameOrigin(req)).toThrow(ForbiddenError);
    });
  });

  describe("Login rate limiter", () => {
    it("blocks after 10 failed attempts within 15 minutes and resets on success", () => {
      const key = "192.0.2.1:dad@example.com";
      const baseTime = 1_700_000_000_000;

      for (let i = 0; i < 10; i += 1) {
        expect(checkLoginRateLimit(key, baseTime + i * 1000).allowed).toBe(
          true
        );
        recordFailedLoginAttempt(key, baseTime + i * 1000);
      }

      const blocked = checkLoginRateLimit(key, baseTime + 20_000);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

      // Successful login resets limiter
      resetLoginRateLimit(key);
      expect(checkLoginRateLimit(key, baseTime + 21_000).allowed).toBe(true);
    });
  });
});
