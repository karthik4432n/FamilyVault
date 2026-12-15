"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSearch, FolderOpen, Search, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { DocumentCard } from "@/components/vault/document-card";
import {
  DeleteDocumentDialog,
  DocumentPreviewDialog,
  RenameDocumentDialog,
} from "@/components/vault/document-dialogs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ALL_FAMILY_OWNER_OPTION,
  DOCUMENTS_PAGE_SIZE,
  FILE_CATEGORY_LABELS,
} from "@/lib/constants";
import { getDocumentBadgeInfo } from "@/lib/format";
import {
  clearSignedUrlCache,
  getBatchPreviewSignedUrls,
  getCachedPreviewUrl,
  getFreshSignedDocumentUrl,
  seedBatchPreviewUrls,
  triggerSignedDownload,
} from "@/lib/signed-url-client";
import { cn } from "@/lib/utils";
import { matchesFileCategory } from "@/lib/validation/documents";
import type {
  DocumentWithOwner,
  FileCategoryFilter,
  ProfileRecord,
  SignedDocumentUrlResponse,
  UserRole,
} from "@/types/database";

interface DocumentBrowserProps {
  documents: DocumentWithOwner[];
  viewerRole: UserRole;
  currentProfileId?: string;
  familyMembers: ProfileRecord[];
  isPreviewMode: boolean;
  initialThumbnailUrls?: Record<string, SignedDocumentUrlResponse>;
  initialMemberFilter?: string;
  sectionTitle?: string;
  maxItems?: number;
  pageSize?: number;
  uploadHref?: string;
}

const FILE_CATEGORIES: readonly FileCategoryFilter[] = [
  "all",
  "pdf",
  "image",
  "word",
  "excel",
];

export function DocumentBrowser({
  documents,
  viewerRole,
  currentProfileId,
  familyMembers,
  isPreviewMode,
  initialThumbnailUrls,
  initialMemberFilter = "all",
  sectionTitle,
  maxItems,
  pageSize = DOCUMENTS_PAGE_SIZE,
  uploadHref = "/upload",
}: DocumentBrowserProps) {
  const router = useRouter();
  const [prevDocumentsProp, setPrevDocumentsProp] = useState(documents);
  const [localDocuments, setLocalDocuments] =
    useState<DocumentWithOwner[]>(documents);
  const [batchThumbnailUrls, setBatchThumbnailUrls] = useState<
    Record<string, string>
  >({});
  const retriedThumbnailDocsRef = useRef(new Set<string>());

  const handleThumbnailError = useCallback(
    async (doc: DocumentWithOwner) => {
      if (isPreviewMode || retriedThumbnailDocsRef.current.has(doc.id)) {
        return;
      }
      retriedThumbnailDocsRef.current.add(doc.id);

      try {
        const refreshed = await getBatchPreviewSignedUrls([doc.id], {
          forceRefresh: true,
        });
        const nextUrl = refreshed[doc.id]?.url;
        if (nextUrl) {
          setBatchThumbnailUrls((prev) => ({
            ...prev,
            [doc.id]: nextUrl,
          }));
        }
      } catch {
        // Fall back to generic document icon without retrying again
      }
    },
    [isPreviewMode]
  );

  if (documents !== prevDocumentsProp) {
    setPrevDocumentsProp(documents);
    setLocalDocuments(documents);
  }

  const [searchQuery, setSearchQuery] = useState("");
  const [fileCategory, setFileCategory] = useState<FileCategoryFilter>("all");
  const [memberFilter, setMemberFilter] = useState<string>(initialMemberFilter);
  const [visibleCount, setVisibleCount] = useState(pageSize);

  const [previewDoc, setPreviewDoc] = useState<DocumentWithOwner | null>(null);
  const [renameDoc, setRenameDoc] = useState<DocumentWithOwner | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteDoc, setDeleteDoc] = useState<DocumentWithOwner | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = localDocuments.filter((doc) => {
      if (viewerRole === "family" && memberFilter !== "all") {
        if (memberFilter === ALL_FAMILY_OWNER_OPTION) {
          if (!doc.is_shared_with_family) return false;
        } else if (doc.owner_profile_id !== memberFilter) {
          return false;
        }
      }

      if (
        !matchesFileCategory(doc.mime_type, doc.original_filename, fileCategory)
      ) {
        return false;
      }

      if (!q) {
        return true;
      }

      const matchesName = doc.display_name.toLowerCase().includes(q);
      const matchesFilename = doc.original_filename.toLowerCase().includes(q);
      const matchesOwner =
        viewerRole === "family" && doc.owner_name.toLowerCase().includes(q);
      const matchesShared =
        Boolean(doc.is_shared_with_family) && "all family".includes(q);

      return matchesName || matchesFilename || matchesOwner || matchesShared;
    });

    return typeof maxItems === "number" ? matched.slice(0, maxItems) : matched;
  }, [
    localDocuments,
    viewerRole,
    memberFilter,
    fileCategory,
    searchQuery,
    maxItems,
  ]);

  const renderedDocuments = useMemo(() => {
    if (typeof maxItems === "number") {
      return filteredDocuments;
    }
    return filteredDocuments.slice(0, visibleCount);
  }, [filteredDocuments, maxItems, visibleCount]);

  const hasMoreDocuments =
    typeof maxItems !== "number" &&
    filteredDocuments.length > renderedDocuments.length;
  const remainingDocumentsCount =
    filteredDocuments.length - renderedDocuments.length;

  useEffect(() => {
    if (isPreviewMode) {
      return;
    }

    seedBatchPreviewUrls(initialThumbnailUrls);

    const missingImageIds = renderedDocuments
      .filter(
        (doc) =>
          getDocumentBadgeInfo(doc.mime_type, doc.original_filename).kind ===
            "image" &&
          !initialThumbnailUrls?.[doc.id]?.url &&
          !getCachedPreviewUrl(doc.id)
      )
      .map((doc) => doc.id);

    if (missingImageIds.length === 0) {
      return;
    }

    let cancelled = false;

    getBatchPreviewSignedUrls(missingImageIds)
      .then((urls) => {
        if (cancelled) return;
        const resolved: Record<string, string> = {};
        for (const [docId, entry] of Object.entries(urls)) {
          resolved[docId] = entry.url;
        }
        if (Object.keys(resolved).length > 0) {
          setBatchThumbnailUrls((prev) => ({ ...prev, ...resolved }));
        }
      })
      .catch(() => {
        // Fallback gracefully to image type icons
      });

    return () => {
      cancelled = true;
    };
  }, [isPreviewMode, initialThumbnailUrls, renderedDocuments]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    fileCategory !== "all" ||
    (viewerRole === "family" && memberFilter !== "all");

  const resetFilters = () => {
    setSearchQuery("");
    setFileCategory("all");
    setMemberFilter("all");
    setVisibleCount(pageSize);
  };

  const handleDownload = async (doc: DocumentWithOwner) => {
    if (isPreviewMode) {
      toast.info(
        `Preview mode: "${doc.original_filename}" will download via short-lived signed URL once Supabase Storage is connected.`
      );
      return;
    }

    if (downloadingDocId === doc.id) {
      return;
    }

    setDownloadingDocId(doc.id);
    try {
      const signed = await getFreshSignedDocumentUrl(doc.id, "download");
      triggerSignedDownload(signed.url, signed.filename || doc.original_filename);
      toast.success("Download started.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to start download. Please try again."
      );
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleRenameConfirm = async (
    doc: DocumentWithOwner,
    newDisplayName: string
  ) => {
    if (isPreviewMode) {
      toast.info(
        `Preview mode: renaming "${doc.display_name}" to "${newDisplayName}" will persist once connected to Supabase.`
      );
      setRenameDoc(null);
      return;
    }

    if (isRenaming) return;
    setIsRenaming(true);
    setRenameError(null);

    try {
      const response = await fetch(
        `/api/documents/${encodeURIComponent(doc.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayName: newDisplayName }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        document?: { display_name: string; updated_at: string };
        error?: string;
      };

      if (!response.ok || !payload.document) {
        const message =
          payload.error ?? "Unable to rename document. Please try again.";
        setRenameError(message);
        toast.error(message);
        return;
      }

      const updatedName = payload.document.display_name;
      const updatedAt = payload.document.updated_at;

      clearSignedUrlCache(doc.id);
      setLocalDocuments((prev) =>
        prev.map((item) =>
          item.id === doc.id
            ? { ...item, display_name: updatedName, updated_at: updatedAt }
            : item
        )
      );
      setPreviewDoc((prev) =>
        prev?.id === doc.id
          ? { ...prev, display_name: updatedName, updated_at: updatedAt }
          : prev
      );

      toast.success("Document renamed successfully.");
      setRenameDoc(null);
      router.refresh();
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      const message = offline
        ? "Internet connection unavailable. Please try again."
        : "Unable to rename document. Please try again.";
      setRenameError(message);
      toast.error(message);
    } finally {
      setIsRenaming(false);
    }
  };

  const handleDeleteConfirm = async (doc: DocumentWithOwner) => {
    if (viewerRole !== "individual") {
      return;
    }

    if (isPreviewMode) {
      toast.info(
        `Preview mode: deleting "${doc.display_name}" will be enabled once connected to Supabase.`
      );
      setDeleteDoc(null);
      return;
    }

    if (isDeleting) return;
    setIsDeleting(true);

    try {
      const response = await fetch(
        `/api/documents/${encodeURIComponent(doc.id)}`,
        {
          method: "DELETE",
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        deleted?: boolean;
        storageCleanupPending?: boolean;
        error?: string;
      };

      if (!response.ok || (!payload.deleted && !payload.ok)) {
        toast.error(
          payload.error ?? "Unable to delete document. Please try again."
        );
        return;
      }

      clearSignedUrlCache(doc.id);
      setLocalDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      if (previewDoc?.id === doc.id) {
        setPreviewDoc(null);
      }

      if (payload.storageCleanupPending) {
        toast.info("Document deleted. Storage cleanup will finish shortly.");
      } else {
        toast.success("Document deleted.");
      }
      setDeleteDoc(null);
      router.refresh();
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      toast.error(
        offline
          ? "Internet connection unavailable. Please try again."
          : "Unable to delete document. Please try again."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className="space-y-5" aria-label="Document list and search">
      {/* Search Bar */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-400 dark:text-zinc-400"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setVisibleCount(pageSize);
          }}
          placeholder={
            viewerRole === "family"
              ? "Search by document name, filename, or family member..."
              : "Search by document name or filename..."
          }
          aria-label="Search documents"
          className="h-12 rounded-2xl border-slate-200 bg-white pl-12 pr-11 text-base shadow-xs placeholder:text-slate-400 focus-visible:border-blue-500 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:placeholder:text-zinc-400"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            aria-label="Clear search"
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-400 dark:hover:bg-[#1f1f1f] dark:hover:text-white"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter by file type"
        >
          {FILE_CATEGORIES.map((category) => {
            const active = fileCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => {
                  setFileCategory(category);
                  setVisibleCount(pageSize);
                }}
                className={cn(
                  "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:hover:bg-[#1a1a1a]"
                )}
              >
                {FILE_CATEGORY_LABELS[category]}
              </button>
            );
          })}
        </div>

        {viewerRole === "family" && familyMembers.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter by family member"
          >
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mr-1">
              Family Member:
            </span>
            <button
              type="button"
              onClick={() => {
                setMemberFilter("all");
                setVisibleCount(pageSize);
              }}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm font-medium transition-colors",
                memberFilter === "all"
                  ? "bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-600 dark:text-white dark:border-blue-600"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:hover:bg-[#1a1a1a]"
              )}
            >
              All Family
            </button>
            <button
              type="button"
              onClick={() => {
                setMemberFilter(ALL_FAMILY_OWNER_OPTION);
                setVisibleCount(pageSize);
              }}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm font-medium transition-colors",
                memberFilter === ALL_FAMILY_OWNER_OPTION
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-600 dark:text-white dark:border-emerald-600"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:hover:bg-[#1a1a1a]"
              )}
            >
              Shared with All
            </button>
            {familyMembers.map((member) => {
              const active = memberFilter === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    setMemberFilter(member.id);
                    setVisibleCount(pageSize);
                  }}
                  className={cn(
                    "h-8 rounded-full px-3.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-600 dark:text-white dark:border-blue-600"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:hover:bg-[#1a1a1a]"
                  )}
                >
                  {member.full_name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Section Title & Count */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
          {sectionTitle ??
            (viewerRole === "family" ? "All Family Documents" : "My Documents")}
        </h2>
        <span className="text-sm text-slate-500 dark:text-zinc-400">
          {filteredDocuments.length}{" "}
          {filteredDocuments.length === 1 ? "document" : "documents"}
        </span>
      </div>

      {/* Document Cards or Empty States */}
      {localDocuments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-[#2e2e2e] dark:bg-[#121212]">
          <span className="mb-3 inline-flex size-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-600/20 dark:text-blue-400">
            <FolderOpen className="size-7" aria-hidden="true" />
          </span>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            No documents uploaded yet
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-600 dark:text-zinc-400">
            Keep important IDs, receipts, certificates, and forms safe in one place.
          </p>
          <Link
            href={uploadHref}
            className={cn(
              buttonVariants({ size: "lg" }),
              "mt-5 h-11 rounded-xl px-6 text-base font-medium"
            )}
          >
            <Upload className="size-4" aria-hidden="true" />
            <span>Upload Your First Document</span>
          </Link>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-[#2e2e2e] dark:bg-[#121212]">
          <span className="mb-3 inline-flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-[#1f1f1f] dark:text-zinc-400">
            <FileSearch className="size-7" aria-hidden="true" />
          </span>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            No documents found
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-600 dark:text-zinc-400">
            Try a different search word or clear your active filters.
          </p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={resetFilters}
              className="mt-4 h-10 rounded-xl px-5 text-sm font-medium"
            >
              Show All Documents
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {renderedDocuments.map((doc) => (
              <DocumentCard
                key={doc.id}
                document={doc}
                viewerRole={viewerRole}
                currentProfileId={currentProfileId}
                thumbnailUrl={
                  isPreviewMode
                    ? null
                    : (batchThumbnailUrls[doc.id] ??
                      initialThumbnailUrls?.[doc.id]?.url ??
                      null)
                }
                isDownloading={downloadingDocId === doc.id}
                onPreview={(selected) => setPreviewDoc(selected)}
                onDownload={(selected) => void handleDownload(selected)}
                onRename={(selected) => {
                  setRenameError(null);
                  setRenameDoc(selected);
                }}
                onDelete={
                  viewerRole === "individual"
                    ? (selected) => setDeleteDoc(selected)
                    : undefined
                }
                onThumbnailError={(selected) => void handleThumbnailError(selected)}
              />
            ))}
          </div>

          {hasMoreDocuments && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleCount((prev) => prev + pageSize)}
                className="h-11 rounded-xl border-slate-200 bg-white px-6 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:hover:bg-[#1a1a1a]"
              >
                Show more ({remainingDocumentsCount} remaining)
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Dialogs */}
      <DocumentPreviewDialog
        key={previewDoc?.id ?? "preview-closed"}
        document={previewDoc}
        viewerRole={viewerRole}
        isPreviewMode={isPreviewMode}
        isDownloading={Boolean(previewDoc && downloadingDocId === previewDoc.id)}
        onClose={() => setPreviewDoc(null)}
        onDownload={(selected) => void handleDownload(selected)}
      />

      <RenameDocumentDialog
        key={renameDoc?.id ?? "rename-closed"}
        document={renameDoc}
        isSaving={isRenaming}
        serverError={renameError}
        onClose={() => {
          setRenameError(null);
          setRenameDoc(null);
        }}
        onConfirm={handleRenameConfirm}
      />

      {viewerRole === "individual" && (
        <DeleteDocumentDialog
          document={deleteDoc}
          isDeleting={isDeleting}
          onClose={() => setDeleteDoc(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}
    </section>
  );
}
