import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockWorkerOptions = { workerSrc: "" };
const mockGetDocument = vi.fn();

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: mockWorkerOptions,
  getDocument: (...args: unknown[]) => mockGetDocument(...args),
}));

import { PdfPreviewViewer } from "@/components/vault/pdf-preview-viewer";

function createMockPdfDocument(numPages = 3) {
  const renderCalls: Array<{ scale: number; transform?: number[]; pageNumber: number }> = [];
  const destroyDoc = vi.fn(async () => {});

  const getPage = vi.fn(async (pageNumber: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 400 * scale,
      height: 600 * scale,
      scale,
    }),
    render: (params: {
      canvas: HTMLCanvasElement;
      viewport: { scale: number };
      transform?: number[];
    }) => {
      renderCalls.push({
        pageNumber,
        scale: params.viewport.scale,
        transform: params.transform,
      });
      return {
        promise: Promise.resolve(),
        cancel: vi.fn(),
      };
    },
  }));

  return {
    doc: {
      numPages,
      getPage,
      destroy: destroyDoc,
    },
    renderCalls,
    getPage,
    destroyDoc,
  };
}

describe("PdfPreviewViewer", () => {
  const originalDpr = window.devicePixelRatio;

  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkerOptions.workerSrc = "";
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 2,
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D
    );
  });

  afterEach(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: originalDpr,
    });
    vi.restoreAllMocks();
  });

  it("shows loading state, configures workerSrc, renders high-DPI canvas, and enforces next/prev/zoom bounds", async () => {
    let resolveLoad!: (doc: unknown) => void;
    mockGetDocument.mockReturnValue({
      promise: new Promise((resolve) => {
        resolveLoad = resolve;
      }),
      destroy: vi.fn(),
    });

    const onRequestFreshUrl = vi.fn(async () => null);
    render(
      <PdfPreviewViewer
        documentId="doc-pdf-1"
        documentTitle="Tax Return.pdf"
        previewUrl="https://signed.example/pdf-1?token=t1"
        onRequestFreshUrl={onRequestFreshUrl}
      />
    );

    expect(screen.getByText(/loading pdf preview/i)).toBeInTheDocument();

    const mockPdf = createMockPdfDocument(3);
    await act(async () => {
      resolveLoad(mockPdf.doc);
    });

    await waitFor(() => {
      expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
      expect(mockPdf.getPage).toHaveBeenCalledWith(1);
    });

    expect(mockWorkerOptions.workerSrc).toContain("pdf.worker");
    const canvas = screen.getByLabelText("PDF preview of Tax Return.pdf") as HTMLCanvasElement;
    // HiDPI scaling (devicePixelRatio = 2): backing buffer is 2x CSS width
    expect(canvas.width).toBe(1120);
    expect(canvas.style.width).toBe("560px");
    expect(mockPdf.renderCalls[0].transform).toEqual([2, 0, 0, 2, 0, 0]);

    const prevBtn = screen.getByRole("button", { name: /previous page/i });
    const nextBtn = screen.getByRole("button", { name: /next page/i });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Navigate to Page 2 and Page 3
    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
      expect(mockPdf.getPage).toHaveBeenCalledWith(2);
    });
    expect(prevBtn).not.toBeDisabled();

    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    });
    expect(nextBtn).toBeDisabled();

    fireEvent.click(prevBtn);
    await waitFor(() => {
      expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    });

    // Zoom in and out
    fireEvent.click(screen.getByRole("button", { name: /zoom in/i }));
    expect(screen.getByText("125%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /zoom out/i }));
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("preserves current page and zoom when signed previewUrl renews for the same document", async () => {
    const mockPdf = createMockPdfDocument(4);
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve(mockPdf.doc),
      destroy: vi.fn(),
    });

    const onRequestFreshUrl = vi.fn(async () => null);
    const { rerender } = render(
      <PdfPreviewViewer
        documentId="doc-pdf-2"
        documentTitle="Lease.pdf"
        previewUrl="https://signed.example/pdf-2?token=t1"
        onRequestFreshUrl={onRequestFreshUrl}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Page 1 of 4")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /next page/i }));
    await waitFor(() => {
      expect(screen.getByText("Page 2 of 4")).toBeInTheDocument();
    });

    // Background signed URL refresh arrives
    rerender(
      <PdfPreviewViewer
        documentId="doc-pdf-2"
        documentTitle="Lease.pdf"
        previewUrl="https://signed.example/pdf-2?token=t2"
        onRequestFreshUrl={onRequestFreshUrl}
      />
    );

    expect(mockGetDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Page 2 of 4")).toBeInTheDocument();
  });

  it("retries once with a fresh signed URL if initial PDF load fails, then renders fallback Open PDF link if retry also fails", async () => {
    const mockPdf = createMockPdfDocument(2);
    mockGetDocument
      .mockImplementationOnce(() => ({
        promise: Promise.reject(new Error("403 Expired")),
        destroy: vi.fn(),
      }))
      .mockImplementationOnce(() => ({
        promise: Promise.resolve(mockPdf.doc),
        destroy: vi.fn(),
      }));

    const onRequestFreshUrl = vi.fn(
      async () => "https://signed.example/pdf-3?token=fresh"
    );

    render(
      <PdfPreviewViewer
        documentId="doc-pdf-3"
        documentTitle="Passport.pdf"
        previewUrl="https://signed.example/pdf-3?token=expired"
        onRequestFreshUrl={onRequestFreshUrl}
      />
    );

    await waitFor(() => {
      expect(onRequestFreshUrl).toHaveBeenCalledTimes(1);
      expect(mockGetDocument).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    });

    // Now test unrecoverable load error showing Open PDF + Retry fallback buttons
    mockGetDocument.mockReset();
    mockGetDocument.mockImplementation(() => ({
      promise: Promise.reject(new Error("Corrupt PDF")),
      destroy: vi.fn(),
    }));
    const onFailFreshUrl = vi.fn(
      async () => "https://signed.example/pdf-4?token=latest"
    );

    render(
      <PdfPreviewViewer
        documentId="doc-pdf-4"
        documentTitle="Broken.pdf"
        previewUrl="https://signed.example/pdf-4?token=old"
        onRequestFreshUrl={onFailFreshUrl}
      />
    );

    const openLink = await screen.findByRole("link", { name: /open pdf/i });
    expect(openLink).toHaveAttribute(
      "href",
      "https://signed.example/pdf-4?token=latest"
    );
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("button", { name: /^retry$/i })).toBeInTheDocument();
  });
});
