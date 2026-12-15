"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { DocumentIcon } from "@/components/vault/document-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDocumentDate, formatFileSize } from "@/lib/format";
import {
  computeRenewalDelayMs,
  getFreshSignedDocumentUrl,
} from "@/lib/signed-url-client";
import { cn } from "@/lib/utils";
import {
  isPreviewableMimeType,
  renameDocumentSchema,
} from "@/lib/validation/documents";
import type { DocumentWithOwner, UserRole } from "@/types/database";

interface PreviewDialogProps {
  document: DocumentWithOwner | null;
  viewerRole: UserRole;
  isPreviewMode?: boolean;
  isDownloading?: boolean;
  onClose: () => void;
  onDownload: (doc: DocumentWithOwner) => void;
}

const PdfPreviewViewer = dynamic(
  () =>
    import("@/components/vault/pdf-preview-viewer").then(
      (mod) => mod.PdfPreviewViewer
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[240px] w-full flex-col items-center justify-center gap-3 p-8 text-center text-slate-600 dark:text-zinc-300">
        <Loader2 className="size-8 animate-spin text-blue-600 dark:text-blue-400" />
        <p className="text-sm font-medium">Loading PDF viewer...</p>
      </div>
    ),
  }
);

export function DocumentPreviewDialog({
  document,
  viewerRole,
  isPreviewMode = false,
  isDownloading = false,
  onClose,
  onDownload,
}: PreviewDialogProps) {
  const canInlinePreview = document
    ? isPreviewableMimeType(document.mime_type)
    : false;
  const isPdf = document?.mime_type.toLowerCase() === "application/pdf";
  const shouldFetchLive = Boolean(document && !isPreviewMode && canInlinePreview);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(shouldFetchLive);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [mediaRetried, setMediaRetried] = useState(false);
  const [loadedDimensions, setLoadedDimensions] = useState<{
    docId: string;
    width: number;
    height: number;
  } | null>(null);

  const imageDimensions =
    document && loadedDimensions?.docId === document.id
      ? { width: loadedDimensions.width, height: loadedDimensions.height }
      : null;

  useEffect(() => {
    if (!document || isPreviewMode || !canInlinePreview) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const docId = document.id;

    async function fetchAndSchedule(
      forceRefresh: boolean,
      fromScheduledRenewal = false
    ) {
      try {
        const res = await getFreshSignedDocumentUrl(docId, "preview", {
          forceRefresh,
        });
        if (cancelled) return;

        setPreviewUrl(res.url);
        setPreviewError(null);
        setIsLoadingPreview(false);
        if (fromScheduledRenewal) {
          setMediaRetried(false);
        }

        const delayMs = computeRenewalDelayMs(res.expiresAt);
        timerId = setTimeout(() => {
          if (!cancelled) {
            void fetchAndSchedule(true, true);
          }
        }, delayMs);
      } catch (err) {
        if (cancelled) return;
        setPreviewUrl(null);
        setIsLoadingPreview(false);
        setPreviewError(
          err instanceof Error
            ? err.message
            : "Unable to load preview. Please try again."
        );
      }
    }

    void fetchAndSchedule(retryCount > 0, false);

    return () => {
      cancelled = true;
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [document, isPreviewMode, canInlinePreview, retryCount]);

  const handleManualRetry = () => {
    setMediaRetried(false);
    setIsLoadingPreview(true);
    setPreviewError(null);
    setRetryCount((prev) => prev + 1);
  };

  const handleMediaError = () => {
    if (!document || isPreviewMode) return;
    if (!mediaRetried) {
      setMediaRetried(true);
      setIsLoadingPreview(true);
      setPreviewError(null);
      setRetryCount((prev) => prev + 1);
    } else {
      setPreviewUrl(null);
      setPreviewError("Preview link expired or could not be displayed.");
    }
  };

  const handleRequestFreshPdfUrl = useCallback(async (): Promise<
    string | null
  > => {
    if (!document || isPreviewMode) {
      return null;
    }
    try {
      const res = await getFreshSignedDocumentUrl(document.id, "preview", {
        forceRefresh: true,
      });
      setPreviewUrl(res.url);
      return res.url;
    } catch {
      return null;
    }
  }, [document, isPreviewMode]);

  const isImagePreviewActive = Boolean(
    !isLoadingPreview && !previewError && canInlinePreview && previewUrl && !isPdf
  );

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overflow-x-hidden sm:max-w-2xl rounded-2xl p-5 sm:p-6">
        {document && (
          <>
            <DialogHeader className="min-w-0 pr-8">
              <DialogTitle className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white [overflow-wrap:anywhere]">
                {document.display_name}
              </DialogTitle>
              <DialogDescription className="text-sm text-slate-600 dark:text-zinc-400 [overflow-wrap:anywhere]">
                {document.original_filename} · {formatFileSize(document.file_size)} ·{" "}
                {formatDocumentDate(document.created_at)}
                {viewerRole === "family" ? ` · ${document.owner_name}` : ""}
              </DialogDescription>
            </DialogHeader>

            {isImagePreviewActive && previewUrl ? (
              <div className="my-2 flex w-full justify-center">
                <div
                  data-testid="image-preview-container"
                  style={
                    imageDimensions
                      ? {
                          aspectRatio: `${imageDimensions.width} / ${imageDimensions.height}`,
                          width: `min(100%, ${Number(
                            (
                              (70 * imageDimensions.width) /
                              imageDimensions.height
                            ).toFixed(3)
                          )}vh, ${imageDimensions.width}px)`,
                          maxWidth: "min(92vw, 672px)",
                          maxHeight: "70vh",
                        }
                      : undefined
                  }
                  className={cn(
                    "relative overflow-hidden rounded-xl border border-slate-200 dark:border-[#2e2e2e]",
                    !imageDimensions &&
                      "flex min-h-[220px] w-full items-center justify-center bg-slate-50 dark:bg-black"
                  )}
                >
                  {!imageDimensions && (
                    <div className="flex flex-col items-center gap-3 p-8 text-center text-slate-600 dark:text-zinc-300">
                      <Loader2 className="size-8 animate-spin text-blue-600 dark:text-blue-400" />
                      <p className="text-sm font-medium">
                        Loading secure preview...
                      </p>
                    </div>
                  )}
                  <Image
                    src={previewUrl}
                    alt={document.display_name}
                    width={imageDimensions?.width ?? 1200}
                    height={imageDimensions?.height ?? 900}
                    sizes="(max-width: 768px) 92vw, 672px"
                    unoptimized
                    onLoad={(event) => {
                      setMediaRetried(false);
                      const { naturalWidth, naturalHeight } =
                        event.currentTarget;
                      if (naturalWidth > 0 && naturalHeight > 0) {
                        setLoadedDimensions({
                          docId: document.id,
                          width: naturalWidth,
                          height: naturalHeight,
                        });
                      }
                    }}
                    onError={handleMediaError}
                    className={cn(
                      "block h-full w-full object-contain",
                      !imageDimensions &&
                        "pointer-events-none absolute inset-0 opacity-0"
                    )}
                  />
                </div>
              </div>
            ) : (
              <div className="my-2 flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-[#2e2e2e] dark:bg-black">
                {isLoadingPreview && !previewUrl ? (
                  <div className="flex flex-col items-center gap-3 p-8 text-center text-slate-600 dark:text-zinc-300">
                    <Loader2 className="size-8 animate-spin text-blue-600 dark:text-blue-400" />
                    <p className="text-sm font-medium">
                      Loading secure preview...
                    </p>
                  </div>
                ) : previewError ? (
                  <div className="flex max-w-md flex-col items-center gap-3 p-8 text-center">
                    <DocumentIcon
                      mimeType={document.mime_type}
                      originalFilename={document.original_filename}
                      size="lg"
                    />
                    <p className="text-sm text-slate-700 dark:text-zinc-300">
                      {previewError}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleManualRetry}
                      className="h-10 rounded-xl px-4 text-sm font-medium"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      <span>Retry Preview</span>
                    </Button>
                  </div>
                ) : canInlinePreview && previewUrl && isPdf ? (
                  <PdfPreviewViewer
                    key={document.id}
                    documentId={document.id}
                    documentTitle={document.display_name}
                    previewUrl={previewUrl}
                    onRequestFreshUrl={handleRequestFreshPdfUrl}
                  />
                ) : (
                  <div className="flex max-w-md flex-col items-center gap-3 p-8 text-center">
                    <DocumentIcon
                      mimeType={document.mime_type}
                      originalFilename={document.original_filename}
                      size="lg"
                    />
                    {isPreviewMode && canInlinePreview ? (
                      <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                        Preview mode: live PDF and image previews load via
                        auto-renewing short-lived signed URLs once Supabase
                        Storage is connected.
                      </p>
                    ) : (
                      <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                        In-browser preview is available for PDF and image files.
                        Download this original file to open it on your device.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <DialogFooter className="mx-0 mb-0 bg-transparent border-t-0 p-0 mt-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="h-11 rounded-xl px-5 text-sm font-medium"
              >
                Close
              </Button>
              <Button
                type="button"
                disabled={isDownloading}
                onClick={() => onDownload(document)}
                className="h-11 rounded-xl px-5 text-sm font-semibold"
              >
                <Download className="size-4" aria-hidden="true" />
                <span>
                  {isDownloading ? "Preparing..." : "Download Original File"}
                </span>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface RenameDialogProps {
  document: DocumentWithOwner | null;
  isSaving?: boolean;
  serverError?: string | null;
  onClose: () => void;
  onConfirm: (doc: DocumentWithOwner, newDisplayName: string) => Promise<void> | void;
}

export function RenameDocumentDialog({
  document,
  isSaving = false,
  serverError = null,
  onClose,
  onConfirm,
}: RenameDialogProps) {
  const [nameInput, setNameInput] = useState(document?.display_name ?? "");
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (open: boolean) => {
    if (!open && !isSaving) {
      setError(null);
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!document || isSaving) return;

    const parsed = renameDocumentSchema.safeParse({ displayName: nameInput });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please enter a valid name.");
      return;
    }

    setError(null);
    await onConfirm(document, parsed.data.displayName);
  };

  const displayedError = error ?? serverError;

  return (
    <Dialog open={Boolean(document)} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overflow-x-hidden sm:max-w-md rounded-2xl p-5 sm:p-6">
        {document && (
          <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
            <DialogHeader className="min-w-0 pr-8">
              <DialogTitle className="text-lg font-semibold text-slate-900 dark:text-white">
                Rename Document
              </DialogTitle>
              <DialogDescription className="text-sm text-slate-600 dark:text-zinc-400 [overflow-wrap:anywhere]">
                The original file ({document.original_filename}) stays unchanged.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor="rename-doc-input" className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                Document Name
              </Label>
              <Input
                id="rename-doc-input"
                value={nameInput}
                disabled={isSaving}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Enter a clear document name"
                className="h-11 rounded-xl text-base"
                autoFocus
              />
              {displayedError && (
                <p className="text-sm text-red-600" role="alert">
                  {displayedError}
                </p>
              )}
            </div>

            <DialogFooter className="mx-0 mb-0 bg-transparent border-t-0 p-0 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={onClose}
                className="h-11 rounded-xl px-5 text-sm font-medium"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSaving}
                className="h-11 rounded-xl px-5 text-sm font-semibold"
              >
                {isSaving ? "Saving..." : "Save Name"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface DeleteDialogProps {
  document: DocumentWithOwner | null;
  isDeleting?: boolean;
  onClose: () => void;
  onConfirm: (doc: DocumentWithOwner) => Promise<void> | void;
}

export function DeleteDocumentDialog({
  document,
  isDeleting = false,
  onClose,
  onConfirm,
}: DeleteDialogProps) {
  return (
    <AlertDialog
      open={Boolean(document)}
      onOpenChange={(open) => {
        if (!open && !isDeleting) onClose();
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl p-5 sm:p-6 sm:max-w-md">
        {document && (
          <>
            <AlertDialogHeader className="min-w-0">
              <AlertDialogTitle className="text-lg font-semibold text-slate-900 dark:text-white">
                Delete Document?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400 [overflow-wrap:anywhere]">
                Are you sure you want to permanently remove{" "}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {document.display_name}
                </span>
                ? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="mx-0 mb-0 bg-transparent border-t-0 p-0 pt-2">
              <AlertDialogCancel
                disabled={isDeleting}
                className="h-11 rounded-xl px-5 text-sm font-medium"
              >
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={isDeleting}
                onClick={() => onConfirm(document)}
                className="h-11 rounded-xl px-5 text-sm font-semibold bg-red-600 text-white hover:bg-red-700"
              >
                {isDeleting ? "Deleting..." : "Delete Document"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
