import { File, FileSpreadsheet, FileText, Image as ImageIcon } from "lucide-react";
import { getDocumentBadgeInfo } from "@/lib/format";
import { cn } from "@/lib/utils";

interface DocumentIconProps {
  mimeType: string;
  originalFilename: string;
  thumbnailUrl?: string | null;
  onImageError?: () => void;
  size?: "md" | "lg";
  className?: string;
}

export function DocumentIcon({
  mimeType,
  originalFilename,
  thumbnailUrl,
  onImageError,
  size = "md",
  className,
}: DocumentIconProps) {
  const { kind } = getDocumentBadgeInfo(mimeType, originalFilename);
  const boxClass = size === "lg" ? "size-16 rounded-2xl" : "size-12 rounded-xl";
  const iconClass = size === "lg" ? "size-8" : "size-6";

  if (kind === "image" && thumbnailUrl) {
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden border border-slate-200 bg-slate-100",
          boxClass,
          className
        )}
      >
        {/* Native img loads original signed image URL without server recompression */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbnailUrl}
          alt={originalFilename}
          onError={onImageError}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const palette =
    kind === "pdf"
      ? "bg-rose-50 text-rose-600 border-rose-100"
      : kind === "image"
        ? "bg-blue-50 text-blue-600 border-blue-100"
        : kind === "word"
          ? "bg-indigo-50 text-indigo-600 border-indigo-100"
          : kind === "excel"
            ? "bg-emerald-50 text-emerald-600 border-emerald-100"
            : "bg-slate-100 text-slate-600 border-slate-200";

  const Icon =
    kind === "image"
      ? ImageIcon
      : kind === "excel"
        ? FileSpreadsheet
        : kind === "pdf" || kind === "word"
          ? FileText
          : File;

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center justify-center border",
        palette,
        boxClass,
        className
      )}
      aria-hidden="true"
    >
      <Icon className={iconClass} />
    </div>
  );
}
