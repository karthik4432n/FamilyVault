"use client";

import { useEffect, useState } from "react";
import {
  Download,
  Eye,
  MoreVertical,
  Pencil,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { DocumentIcon } from "@/components/vault/document-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  formatDocumentDate,
  formatFileSize,
  getDocumentBadgeInfo,
} from "@/lib/format";
import { getFreshSignedDocumentUrl } from "@/lib/signed-url-client";
import type { DocumentWithOwner, UserRole } from "@/types/database";

interface DocumentCardProps {
  document: DocumentWithOwner;
  viewerRole: UserRole;
  currentProfileId?: string;
  isPreviewMode?: boolean;
  isDownloading?: boolean;
  onPreview: (doc: DocumentWithOwner) => void;
  onDownload: (doc: DocumentWithOwner) => void;
  onRename: (doc: DocumentWithOwner) => void;
  onDelete?: (doc: DocumentWithOwner) => void;
}

export function DocumentCard({
  document,
  viewerRole,
  currentProfileId,
  isPreviewMode = false,
  isDownloading = false,
  onPreview,
  onDownload,
  onRename,
  onDelete,
}: DocumentCardProps) {
  const { label: typeLabel, kind } = getDocumentBadgeInfo(
    document.mime_type,
    document.original_filename
  );
  const isOwner =
    !currentProfileId || document.owner_profile_id === currentProfileId;
  const canRename = viewerRole === "family" || isOwner;
  const canDelete = viewerRole === "individual" && isOwner && Boolean(onDelete);

  const showOriginalSubtext =
    document.display_name.trim().toLowerCase() !==
    document.original_filename.trim().toLowerCase();

  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isPreviewMode || kind !== "image") {
      return;
    }

    let cancelled = false;

    getFreshSignedDocumentUrl(document.id, "preview")
      .then((res) => {
        if (!cancelled) {
          setThumbnailUrl(res.url);
        }
      })
      .catch(() => {
        // Fallback gracefully to the recognizable image icon
      });

    return () => {
      cancelled = true;
    };
  }, [document.id, isPreviewMode, kind]);

  const handleThumbnailError = () => {
    setThumbnailUrl(null);
  };

  return (
    <article className="group flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs transition-shadow hover:shadow-sm dark:border-[#2e2e2e] dark:bg-[#121212]">
      <div className="flex min-w-0 items-start gap-3.5">
        <button
          type="button"
          onClick={() => onPreview(document)}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label={`Preview ${document.display_name}`}
        >
          <DocumentIcon
            mimeType={document.mime_type}
            originalFilename={document.original_filename}
            thumbnailUrl={thumbnailUrl}
            onImageError={handleThumbnailError}
          />
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onPreview(document)}
              className="min-w-0 text-left text-base sm:text-lg font-semibold leading-snug text-slate-900 hover:text-blue-700 transition-colors [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:underline dark:text-white dark:hover:text-blue-400"
            >
              {document.display_name}
            </button>
          </div>

          {showOriginalSubtext && (
            <p
              className="truncate text-xs text-slate-500 dark:text-zinc-400"
              title={document.original_filename}
            >
              Original file: {document.original_filename}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            <span>{formatDocumentDate(document.created_at)}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-zinc-600">
              •
            </span>
            <span>{formatFileSize(document.file_size)}</span>
            <Badge
              variant="secondary"
              className="bg-slate-100 text-slate-700 font-medium text-xs dark:bg-[#1f1f1f] dark:text-zinc-200"
            >
              {typeLabel}
            </Badge>
            {document.is_shared_with_family && (
              <Badge
                variant="secondary"
                className="bg-emerald-50 text-emerald-700 border border-emerald-200/70 font-medium text-xs inline-flex items-center gap-1 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900/60"
              >
                <Users className="size-3" aria-hidden="true" />
                <span>All Family</span>
              </Badge>
            )}
            {viewerRole === "family" && !document.is_shared_with_family && (
              <Badge
                variant="secondary"
                className="bg-blue-50 text-blue-700 border border-blue-100 font-medium text-xs inline-flex items-center gap-1 dark:bg-blue-600/20 dark:text-blue-300 dark:border-blue-500/30"
              >
                <User className="size-3" aria-hidden="true" />
                <span>{document.owner_name}</span>
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Card Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#262626]">
        <Button
          type="button"
          variant="outline"
          size="default"
          disabled={isDownloading}
          onClick={() => onDownload(document)}
          className="h-10 flex-1 sm:flex-initial rounded-xl border-blue-200 bg-blue-50 px-4 text-sm font-medium text-blue-700 hover:bg-blue-100 hover:text-blue-800 dark:border-blue-500/40 dark:bg-blue-600/15 dark:text-blue-400 dark:hover:bg-blue-600/25 dark:hover:text-blue-300"
        >
          <Download className="size-4" aria-hidden="true" />
          <span>{isDownloading ? "Preparing..." : "Download"}</span>
        </Button>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="default"
            onClick={() => onPreview(document)}
            className="h-10 rounded-xl px-3 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-[#1f1f1f] dark:hover:text-white"
          >
            <Eye className="size-4" aria-hidden="true" />
            <span>Preview</span>
          </Button>

          {(canRename || canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-10 rounded-xl border-slate-200 text-slate-600 hover:text-slate-900 dark:border-[#3a3a3a] dark:bg-black dark:text-zinc-300 dark:hover:bg-[#1c1c1c] dark:hover:text-white"
                    aria-label={`More options for ${document.display_name}`}
                  />
                }
              >
                <MoreVertical className="size-4" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44 rounded-xl p-1.5">
                <DropdownMenuItem
                  onClick={() => onPreview(document)}
                  className="rounded-lg py-2 text-sm cursor-pointer"
                >
                  <Eye className="size-4" aria-hidden="true" />
                  <span>Preview</span>
                </DropdownMenuItem>
                {canRename && (
                  <DropdownMenuItem
                    onClick={() => onRename(document)}
                    className="rounded-lg py-2 text-sm cursor-pointer"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    <span>Rename</span>
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onDelete?.(document)}
                      className="rounded-lg py-2 text-sm cursor-pointer"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>Delete</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </article>
  );
}
