import Image from "next/image";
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

  const boxPx = size === "lg" ? 64 : 48;

  if (kind === "image" && thumbnailUrl) {
    const isLocalSrc =
      thumbnailUrl.startsWith("blob:") || thumbnailUrl.startsWith("data:");
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden border border-slate-200 bg-slate-100 dark:border-[#333333] dark:bg-[#1c1c1c]",
          boxClass,
          className
        )}
      >
        <Image
          src={thumbnailUrl}
          alt={originalFilename}
          width={boxPx}
          height={boxPx}
          sizes={`${boxPx}px`}
          unoptimized={isLocalSrc}
          onError={onImageError}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const palette =
    kind === "pdf"
      ? "bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900/60"
      : kind === "image"
        ? "bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-600/20 dark:text-blue-400 dark:border-blue-500/30"
        : kind === "word"
          ? "bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-900/60"
          : kind === "excel"
            ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900/60"
            : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#1c1c1c] dark:text-zinc-300 dark:border-[#333333]";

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
