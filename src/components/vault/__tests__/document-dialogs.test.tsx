import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPdfGetDocument = vi.fn();
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: (...args: unknown[]) => mockPdfGetDocument(...args),
}));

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
      expect(img.getAttribute("src")).toBe(
        `https://project.supabase.co/storage/v1/object/sign/${imageDoc.storage_path}?token=preview`
      );
      expect(img.getAttribute("src")).not.toContain("/_next/image");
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

  it("resets mediaRetried after successful preview load so a second expiry auto-retries once again without looping", async () => {
    const state = getPreviewWorkspaceState("family");
    const imageDoc = state.documents.find((d) =>
      d.mime_type.startsWith("image/")
    )!;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: `https://project.supabase.co/storage/v1/object/sign/${imageDoc.storage_path}?token=t1`,
          expiresAt: Date.now() + 60_000,
          ttlSeconds: 60,
          filename: `${imageDoc.id}.jpg`,
          mimeType: "image/jpeg",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: `https://project.supabase.co/storage/v1/object/sign/${imageDoc.storage_path}?token=t2`,
          expiresAt: Date.now() + 120_000,
          ttlSeconds: 60,
          filename: `${imageDoc.id}.jpg`,
          mimeType: "image/jpeg",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: `https://project.supabase.co/storage/v1/object/sign/${imageDoc.storage_path}?token=t3`,
          expiresAt: Date.now() + 180_000,
          ttlSeconds: 60,
          filename: `${imageDoc.id}.jpg`,
          mimeType: "image/jpeg",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentPreviewDialog
        document={imageDoc}
        viewerRole="family"
        isPreviewMode={false}
        onClose={vi.fn()}
        onDownload={vi.fn()}
      />
    );

    // 1. Initial load succeeds
    const container = await screen.findByTestId("image-preview-container");
    const img1 = screen.getByAltText(imageDoc.display_name);
    expect(img1.getAttribute("src")).toContain("token=t1");
    fireImageLoad(img1, 800, 600);
    await waitFor(() => {
      expect(container.style.aspectRatio).toBe("800 / 600");
    });

    // 2. First expiry triggers auto-retry -> loads token=t2
    fireEvent.error(img1);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(
        screen.getByAltText(imageDoc.display_name).getAttribute("src")
      ).toContain("token=t2");
    });

    // 3. Second image loads successfully -> resets mediaRetried back to false
    const img2 = screen.getByAltText(imageDoc.display_name);
    fireImageLoad(img2, 900, 600);
    await waitFor(() => {
      expect(
        screen.getByTestId("image-preview-container").style.aspectRatio
      ).toBe("900 / 600");
    });

    // 4. Second expiry auto-retries again -> loads token=t3
    fireEvent.error(img2);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(screen.getByAltText(imageDoc.display_name).getAttribute("src")).toContain("token=t3");
    });

    // 5. Immediate failure before t3 loads stops safely with error UI (no infinite loop)
    fireEvent.error(screen.getByAltText(imageDoc.display_name));
    expect(
      await screen.findByText(/preview link expired or could not be displayed/i)
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("renders PDF preview with pdf.js and shows Open PDF + Download Original File fallback on failure", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfDoc = state.documents[0];

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D
    );

    mockPdfGetDocument.mockImplementation(() => ({
      promise: Promise.reject(new Error("Unable to parse PDF")),
      destroy: vi.fn(),
    }));

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        url: `https://project.supabase.co/storage/v1/object/sign/${pdfDoc.storage_path}?token=pdf-tok`,
        expiresAt: Date.now() + 60_000,
        ttlSeconds: 60,
        filename: pdfDoc.original_filename,
        mimeType: "application/pdf",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentPreviewDialog
        document={pdfDoc}
        viewerRole="individual"
        isPreviewMode={false}
        onClose={vi.fn()}
        onDownload={vi.fn()}
      />
    );

    const openPdfLink = await screen.findByRole("link", { name: /open pdf/i });
    expect(openPdfLink).toHaveAttribute(
      "href",
      `https://project.supabase.co/storage/v1/object/sign/${pdfDoc.storage_path}?token=pdf-tok`
    );
    expect(
      screen.getByRole("button", { name: /download original file/i })
    ).toBeInTheDocument();
  });
});
