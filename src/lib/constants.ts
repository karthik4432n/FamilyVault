import type { FileCategoryFilter, SupportedExtension } from "@/types/database";

export const STORAGE_BUCKET_NAME = "family-documents" as const;
export const ALL_FAMILY_OWNER_OPTION = "all_family" as const;
export const DOCUMENTS_PAGE_SIZE = 24;

/**
 * 25 MB upload limit per document (matches Supabase storage bucket limit).
 */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_FILE_SIZE_LABEL = "25 MB";

/**
 * Short-lived signed URLs for secure downloads and previews.
 * Client viewers automatically renew before expiry.
 */
export const SIGNED_URL_TTL_SECONDS = 60;
export const THUMBNAIL_SIGNED_URL_TTL_SECONDS = 300;
export const SIGNED_URL_RENEW_BUFFER_SECONDS = 15;

export const SUPPORTED_EXTENSIONS: readonly SupportedExtension[] = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "doc",
  "docx",
  "xls",
  "xlsx",
] as const;

export const SUPPORTED_ACCEPT_ATTRIBUTE =
  ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const EXTENSION_TO_MIME_MAP: Record<SupportedExtension, readonly string[]> = {
  pdf: ["application/pdf"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  doc: ["application/msword"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
};

export const ALLOWED_MIME_TYPES: readonly string[] = Array.from(
  new Set(Object.values(EXTENSION_TO_MIME_MAP).flat())
);

export const PREVIEWABLE_MIME_TYPES: readonly string[] = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];

export const FILE_CATEGORY_LABELS: Record<FileCategoryFilter, string> = {
  all: "All Types",
  pdf: "PDF",
  image: "Images",
  word: "Word Docs",
  excel: "Spreadsheets",
};
