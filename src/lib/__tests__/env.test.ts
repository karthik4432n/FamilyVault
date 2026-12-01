import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "@/lib/env";

describe("Environment configuration & credential isolation", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalAnon === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnon;
    }
  });

  it("reports unconfigured and throws descriptive error when public env vars are missing", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(isSupabaseConfigured()).toBe(false);
    expect(() => getPublicSupabaseEnv()).toThrow(/env\.local\.example/i);
  });

  it("returns public env values when configured", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-anon-key";

    expect(isSupabaseConfigured()).toBe(true);
    expect(getPublicSupabaseEnv()).toEqual({
      url: "https://example.supabase.co",
      anonKey: "public-anon-key",
    });
  });

  it("guards service role key with server-only and never references it in browser client", () => {
    const serverEnvSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/env.server.ts"),
      "utf8"
    );
    const browserClientSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/supabase/client.ts"),
      "utf8"
    );

    expect(serverEnvSource).toContain('import "server-only"');
    expect(browserClientSource).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(browserClientSource).not.toContain("env.server");
  });

  it("ensures no client component or non-test source exposes service role credentials, getPublicUrl, or dangerouslySetInnerHTML", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const files: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          files.push(full);
        }
      }
    }
    walk(srcRoot);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toContain("getPublicUrl");
      expect(content).not.toContain("dangerouslySetInnerHTML");

      if (content.includes('"use client"') || content.includes("'use client'")) {
        expect(content).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
        expect(content).not.toContain("env.server");
        expect(content).not.toContain("createSupabaseAdminClient");
      }
    }
  });
});
