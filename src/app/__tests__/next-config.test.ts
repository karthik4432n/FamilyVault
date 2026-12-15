import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("next.config security headers", () => {
  it("configures CSP worker-src and connect-src directives for pdf.js Supabase previews", async () => {
    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();

    const rootRule = headerRules?.find((rule) => rule.source === "/(.*)");
    expect(rootRule).toBeDefined();

    const cspHeader = rootRule?.headers.find(
      (header) => header.key === "Content-Security-Policy"
    );
    expect(cspHeader).toBeDefined();

    const cspValue = cspHeader?.value ?? "";
    expect(cspValue).toContain("worker-src 'self' blob:");
    expect(cspValue).toContain("connect-src 'self' https://*.supabase.co");
  });
});
