import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

describe("PWA web app manifest", () => {
  it("defines required Android and iOS installability metadata and icons", () => {
    const result = manifest();

    expect(result.name).toBe("FamilyVault");
    expect(result.short_name).toBe("FamilyVault");
    expect(result.description).toBe("Private family document vault");
    expect(result.start_url).toBe("/");
    expect(result.scope).toBe("/");
    expect(result.display).toBe("standalone");
    expect(result.orientation).toBe("portrait");
    expect(result.background_color).toBe("#242424");
    expect(result.theme_color).toBe("#242424");

    const icons = result.icons ?? [];
    expect(icons).toHaveLength(3);
    expect(icons.map((i) => i.src)).toEqual([
      "/FamilyVault-logo-pack/icon-192.png",
      "/FamilyVault-logo-pack/icon-512.png",
      "/FamilyVault-logo-pack/icon-maskable-512.png",
    ]);
    expect(icons.map((i) => i.sizes)).toEqual(["192x192", "512x512", "512x512"]);
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);

    for (const icon of icons) {
      const filePath = path.join(process.cwd(), "public", icon.src);
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(100);
    }

    for (const extraAsset of [
      "FamilyVault-logo-pack/apple-touch-icon.png",
      "FamilyVault-logo-pack/favicon-32.png",
    ]) {
      const assetPath = path.join(process.cwd(), "public", extraAsset);
      expect(fs.existsSync(assetPath)).toBe(true);
      expect(fs.statSync(assetPath).size).toBeGreaterThan(100);
    }
  });
});
