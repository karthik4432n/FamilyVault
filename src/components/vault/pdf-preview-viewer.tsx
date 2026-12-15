"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PdfPreviewViewerProps {
  documentId: string;
  documentTitle: string;
  previewUrl: string;
  onRequestFreshUrl: () => Promise<string | null>;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.25;
const FALLBACK_CONTAINER_WIDTH = 560;

export function PdfPreviewViewer({
  documentId,
  documentTitle,
  previewUrl,
  onRequestFreshUrl,
}: PdfPreviewViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<{ destroy?: () => Promise<void> | void } | null>(
    null
  );
  const loadedDocIdRef = useRef<string | null>(null);
  const retriedExpiredUrlRef = useRef(false);
  const activeUrlRef = useRef(previewUrl);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [pdfVersion, setPdfVersion] = useState(0);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(FALLBACK_CONTAINER_WIDTH);
  const [prevPreviewUrlProp, setPrevPreviewUrlProp] = useState(previewUrl);
  const [latestUrl, setLatestUrl] = useState(previewUrl);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [manualReloadTick, setManualReloadTick] = useState(0);

  if (previewUrl !== prevPreviewUrlProp) {
    setPrevPreviewUrlProp(previewUrl);
    setLatestUrl(previewUrl);
  }

  useEffect(() => {
    activeUrlRef.current = previewUrl;
  }, [previewUrl]);

  // Observe dialog width so PDF pages fit cleanly on mobile and desktop.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const measured = el.clientWidth > 32 ? el.clientWidth - 24 : 0;
      if (measured > 0) {
        setContainerWidth(measured);
      }
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document lazily. Renewed previewUrl values do NOT reset an already-loaded document.
  useEffect(() => {
    if (
      loadedDocIdRef.current === documentId &&
      pdfDocRef.current !== null
    ) {
      return;
    }

    let cancelled = false;
    let activeTask: { destroy?: () => Promise<void> | void } | null = null;

    async function loadPdfDocument() {
      setIsLoadingDoc(true);
      setLoadError(null);

      try {
        const pdfjs = await import("pdfjs-dist");
        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url
          ).toString();
        }

        const openUrl = async (urlToLoad: string) => {
          const loadingTask = pdfjs.getDocument({ url: urlToLoad });
          activeTask = loadingTask;
          loadingTaskRef.current = loadingTask;
          return await loadingTask.promise;
        };

        let doc: PDFDocumentProxy;
        try {
          doc = await openUrl(activeUrlRef.current);
        } catch (initialError) {
          if (cancelled) return;
          if (!retriedExpiredUrlRef.current) {
            retriedExpiredUrlRef.current = true;
            const freshUrl = await onRequestFreshUrl();
            if (cancelled) return;
            if (freshUrl) {
              activeUrlRef.current = freshUrl;
              setLatestUrl(freshUrl);
              doc = await openUrl(freshUrl);
            } else {
              throw initialError;
            }
          } else {
            throw initialError;
          }
        }

        if (cancelled) {
          await doc.cleanup?.().catch(() => undefined);
          await activeTask?.destroy?.();
          return;
        }

        pdfDocRef.current = doc;
        loadedDocIdRef.current = documentId;
        retriedExpiredUrlRef.current = false;
        setNumPages(doc.numPages);
        setCurrentPage((prev) => Math.min(Math.max(1, prev), doc.numPages));
        setIsLoadingDoc(false);
        setPdfVersion((v) => v + 1);
      } catch {
        if (cancelled) return;
        setIsLoadingDoc(false);
        setLoadError(
          "Could not display this PDF inline. You can open it directly or download the original file."
        );
      }
    }

    void loadPdfDocument();

    return () => {
      cancelled = true;
      if (loadedDocIdRef.current !== documentId) {
        void activeTask?.destroy?.();
      }
    };
  }, [documentId, manualReloadTick, onRequestFreshUrl]);

  // Destroy loaded PDF document only when switching documents or unmounting.
  useEffect(() => {
    return () => {
      loadedDocIdRef.current = null;
      const existing = pdfDocRef.current;
      const existingTask = loadingTaskRef.current;
      pdfDocRef.current = null;
      loadingTaskRef.current = null;
      void existing?.cleanup?.().catch(() => undefined);
      void existingTask?.destroy?.();
    };
  }, [documentId]);

  // Render active page to high-DPI canvas whenever document, page, zoom, or width changes.
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas || pdfVersion === 0) {
      return;
    }

    let cancelled = false;

    async function renderCurrentPage() {
      if (!pdfDoc || !canvas) return;
      setIsRenderingPage(true);

      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale =
          baseViewport.width > 0
            ? containerWidth / baseViewport.width
            : 1;
        const cssScale = Math.max(0.25, fitScale * zoom);
        const viewport = page.getViewport({ scale: cssScale });
        const dpr =
          typeof window !== "undefined"
            ? Math.min(window.devicePixelRatio || 1, 3)
            : 1;

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const context = canvas.getContext("2d");
        const task = page.render({
          canvas,
          canvasContext: context ?? undefined,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          renderTaskRef.current = null;
          setIsRenderingPage(false);
        }
      } catch (err) {
        if (
          cancelled ||
          (err instanceof Error && err.name === "RenderingCancelledException")
        ) {
          return;
        }
        setIsRenderingPage(false);
        setLoadError(
          "Unable to render this PDF page. You can open it directly or download the original file."
        );
      }
    }

    void renderCurrentPage();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
    };
  }, [pdfVersion, currentPage, zoom, containerWidth]);

  const handleManualRetry = useCallback(() => {
    retriedExpiredUrlRef.current = false;
    loadedDocIdRef.current = null;
    const existing = pdfDocRef.current;
    const existingTask = loadingTaskRef.current;
    pdfDocRef.current = null;
    loadingTaskRef.current = null;
    void existing?.cleanup?.().catch(() => undefined);
    void existingTask?.destroy?.();
    setLoadError(null);
    setManualReloadTick((prev) => prev + 1);
  }, []);

  if (loadError) {
    return (
      <div
        ref={containerRef}
        className="flex min-h-[240px] w-full flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <span className="inline-flex size-14 items-center justify-center rounded-2xl border border-rose-100 bg-rose-50 text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <FileText className="size-7" aria-hidden="true" />
        </span>
        <p className="max-w-md text-sm text-slate-700 dark:text-zinc-300">
          {loadError}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <a
            href={latestUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "default", size: "default" }),
              "h-10 rounded-xl px-4 text-sm font-medium"
            )}
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            <span>Open PDF</span>
          </a>
          <Button
            type="button"
            variant="outline"
            onClick={handleManualRetry}
            className="h-10 rounded-xl px-4 text-sm font-medium"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex w-full flex-col">
      {/* PDF Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-[#2e2e2e] dark:bg-[#141414]">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoadingDoc || currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
            className="h-8 rounded-lg px-2.5 text-xs font-medium"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Prev</span>
          </Button>

          <span
            className="px-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 tabular-nums"
            aria-live="polite"
          >
            {numPages > 0 ? `Page ${currentPage} of ${numPages}` : "Loading..."}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoadingDoc || numPages === 0 || currentPage >= numPages}
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            aria-label="Next page"
            className="h-8 rounded-lg px-2.5 text-xs font-medium"
          >
            <span className="sr-only sm:not-sr-only">Next</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={isLoadingDoc || zoom <= MIN_ZOOM}
            onClick={() =>
              setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))
            }
            aria-label="Zoom out"
            className="size-8 rounded-lg"
          >
            <ZoomOut className="size-3.5" aria-hidden="true" />
          </Button>
          <span className="w-11 text-center text-xs font-medium text-slate-600 dark:text-zinc-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={isLoadingDoc || zoom >= MAX_ZOOM}
            onClick={() =>
              setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))
            }
            aria-label="Zoom in"
            className="size-8 rounded-lg"
          >
            <ZoomIn className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="relative flex max-h-[62vh] min-h-[240px] w-full justify-center overflow-auto bg-slate-100 p-3 dark:bg-[#0d0d0d]">
        {(isLoadingDoc || isRenderingPage) && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-50/80 text-slate-600 dark:bg-black/75 dark:text-zinc-300">
            <Loader2 className="size-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm font-medium">
              {isLoadingDoc ? "Loading PDF preview..." : "Rendering page..."}
            </p>
          </div>
        )}
        <canvas
          ref={canvasRef}
          aria-label={`PDF preview of ${documentTitle}`}
          className="block rounded-md bg-white shadow-xs"
        />
      </div>
    </div>
  );
}
