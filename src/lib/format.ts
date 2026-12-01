import { getFileExtension } from "@/lib/validation/documents";

export type DocumentVisualKind = "pdf" | "image" | "word" | "excel" | "other";

export interface DocumentBadgeInfo {
  label: string;
  kind: DocumentVisualKind;
}

/**
 * Formats byte count into a friendly human-readable string (e.g. "1.4 MB").
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 KB";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2).replace(/\.0+$/, "")} MB`;
}

/**
 * Formats an ISO timestamp into a clean, easy-to-read date (e.g. "Dec 1, 2026").
 */
export function formatDocumentDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return "Unknown date";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

/**
 * Returns a simple file type label and visual icon category.
 */
export function getDocumentBadgeInfo(
  mimeType: string,
  originalFilename: string
): DocumentBadgeInfo {
  const ext = getFileExtension(originalFilename);
  const mime = mimeType.toLowerCase();

  if (mime === "application/pdf" || ext === "pdf") {
    return { label: "PDF", kind: "pdf" };
  }
  if (mime === "image/png" || ext === "png") {
    return { label: "PNG", kind: "image" };
  }
  if (mime === "image/jpeg" || ext === "jpg" || ext === "jpeg") {
    return { label: "JPG", kind: "image" };
  }
  if (
    mime === "application/msword" ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === "doc" ||
    ext === "docx"
  ) {
    return { label: ext === "doc" ? "DOC" : "DOCX", kind: "word" };
  }
  if (
    mime === "application/vnd.ms-excel" ||
    mime ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    ext === "xls" ||
    ext === "xlsx"
  ) {
    return { label: ext === "xls" ? "XLS" : "XLSX", kind: "excel" };
  }

  return {
    label: ext ? ext.toUpperCase() : "FILE",
    kind: "other",
  };
}
