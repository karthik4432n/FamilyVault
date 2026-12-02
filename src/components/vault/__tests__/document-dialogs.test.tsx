import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentPreviewDialog } from "@/components/vault/document-dialogs";
import { getPreviewWorkspaceState } from "@/lib/preview-data";
import { clearSignedUrlCache } from "@/lib/signed-url-client";

describe("DocumentPreviewDialog adaptive image sizing", () => {
  beforeEach(() => {
    clearSignedUrlCache();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  function mockImageSignedUrl(docId: string, storagePath: string) {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        url: `https://project.supabase.co/storage/v1/object/sign/${storagePath}?token=preview`,
        expiresAt: Date.now() + 60_000,
        ttlSeconds: 60,
        filename: `${docId}.jpg`,
        mimeType: "image/jpeg",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  function fireImageLoad(
    img: HTMLElement,
    naturalWidth: number,
    naturalHeight: number
  ) {
    Object.defineProperty(img, "naturalWidth", {
      configurable: true,
      value: naturalWidth,
    });
    Object.defineProperty(img, "naturalHeight", {
      configurable: true,
      value: naturalHeight,
    });
    fireEvent.load(img);
  }

  it.each([
    {
      orientation: "landscape",
      naturalWidth: 1600,
      naturalHeight: 900,
      expectedAspectRatio: "1600 / 900",
      expectedWidth: "min(100%, 124.444vh, 1600px)",
    },
    {
      orientation: "portrait",
      naturalWidth: 900,
      naturalHeight: 1600,
      expectedAspectRatio: "900 / 1600",
      expectedWidth: "min(100%, 39.375vh, 900px)",
    },
    {
      orientation: "square",
      naturalWidth: 1000,
      naturalHeight: 1000,
      expectedAspectRatio: "1000 / 1000",
      expectedWidth: "min(100%, 70vh, 1000px)",
    },
  ])(
    "adapts container aspect ratio and clears loading background for $orientation images",
    async ({
      naturalWidth,
      naturalHeight,
      expectedAspectRatio,
      expectedWidth,
    }) => {
      const state = getPreviewWorkspaceState("family");
      const imageDoc = state.documents.find((d) =>
        d.mime_type.startsWith("image/")
      )!;
      mockImageSignedUrl(imageDoc.id, imageDoc.storage_path);
      const onDownload = vi.fn();

      render(
        <DocumentPreviewDialog
          document={imageDoc}
          viewerRole="family"
          isPreviewMode={false}
          onClose={vi.fn()}
          onDownload={onDownload}
        />
      );

      const container = await screen.findByTestId("image-preview-container");
      // Neutral background is present only while image dimensions are loading
      expect(container.className).toContain("bg-slate-50");
      expect(container.className).toContain("dark:bg-black");

      const img = screen.getByAltText(imageDoc.display_name);
      expect(img.getAttribute("src")).toContain("/_next/image");
      expect(img.className).not.toContain("object-cover");

      fireImageLoad(img, naturalWidth, naturalHeight);

      await waitFor(() => {
        expect(container.style.aspectRatio).toBe(expectedAspectRatio);
        expect(container.style.width).toBe(expectedWidth);
        expect(container.style.maxWidth).toBe("min(92vw, 672px)");
        expect(container.style.maxHeight).toBe("70vh");
        expect(container.className).not.toContain("bg-slate-50");
        expect(container.className).not.toContain("dark:bg-black");
      });

      expect(img.className).toContain("h-full");
      expect(img.className).toContain("w-full");
      expect(img.className).toContain("object-contain");
      expect(img.className).not.toContain("object-cover");

      fireEvent.click(
        screen.getByRole("button", { name: /download original file/i })
      );
      expect(onDownload).toHaveBeenCalledWith(imageDoc);
    }
  );
});
