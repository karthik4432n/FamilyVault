import { z } from "zod";
import {
  ALL_FAMILY_OWNER_OPTION,
  EXTENSION_TO_MIME_MAP,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  PREVIEWABLE_MIME_TYPES,
  SUPPORTED_EXTENSIONS,
} from "@/lib/constants";
import type {
  DocumentRecord,
  FileCategoryFilter,
  ProfileRecord,
  SupportedExtension,
} from "@/types/database";

export const MAX_DISPLAY_NAME_LENGTH = 160;

const optionalUploadDisplayNameSchema = z
  .string()
  .trim()
  .max(
    MAX_DISPLAY_NAME_LENGTH,
    `Document name must be ${MAX_DISPLAY_NAME_LENGTH} characters or less.`
  )
  .optional();

export const pgUuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Invalid identifier format."
  );

export const renameDocumentSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Please enter a document name.")
    .max(
      MAX_DISPLAY_NAME_LENGTH,
      `Document name must be ${MAX_DISPLAY_NAME_LENGTH} characters or less.`
    ),
});

export const prepareUploadSchema = z.object({
  filename: z.string().min(1, "Please choose a file from your device."),
  mimeType: z.string().default(""),
  fileSize: z.number().finite("Invalid file size."),
  displayName: optionalUploadDisplayNameSchema,
  ownerProfileId: z
    .union([pgUuidSchema, z.literal(ALL_FAMILY_OWNER_OPTION)])
    .optional(),
  shareWithFamily: z.boolean().optional().default(false),
});

export const finalizeUploadSchema = z.object({
  documentId: pgUuidSchema,
  storagePath: z.string().min(1, "Invalid document storage path."),
  originalFilename: z.string().min(1, "Please choose a file with a valid filename."),
  displayName: optionalUploadDisplayNameSchema,
  mimeType: z.string().min(1, "Invalid file MIME type."),
  fileSize: z.number().finite("Invalid file size."),
  ownerProfileId: z
    .union([pgUuidSchema, z.literal(ALL_FAMILY_OWNER_OPTION)])
    .optional(),
  shareWithFamily: z.boolean().optional().default(false),
});

export const cleanupUploadSchema = z.object({
  storagePath: z.string().min(1, "Invalid document storage path."),
  documentId: pgUuidSchema.optional(),
});

export const documentFilterSchema = z.object({
  query: z.string().trim().max(120).default(""),
  fileType: z
    .enum(["all", "pdf", "image", "word", "excel"])
    .default("all"),
  ownerProfileId: z
    .union([pgUuidSchema, z.literal(ALL_FAMILY_OWNER_OPTION)])
    .optional(),
});

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  extension?: SupportedExtension;
  canonicalMimeType?: string;
}

/**
 * Strips any directory prefixes or control characters from a client-supplied filename
 * while keeping the original filename and extension intact for metadata and downloads.
 */
export function sanitizeOriginalFilename(rawFilename: string): string {
  const withoutControls = rawFilename.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const segments = withoutControls.split(/[/\\]+/).filter(Boolean);
  const base = (segments[segments.length - 1] ?? "").trim();
  if (!base || base === "." || base === "..") {
    return "";
  }
  return base;
}

/**
 * Extracts the lowercase file extension without a leading dot.
 */
export function getFileExtension(filename: string): string {
  const trimmed = filename.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return "";
  }
  return trimmed.slice(lastDot + 1).toLowerCase();
}

export function isSupportedExtension(
  ext: string
): ext is SupportedExtension {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(ext);
}

/**
 * Validates file name, extension, MIME type, and file size without mutating content.
 * Preserves the exact uploaded MIME type when valid, or maps from extension when browsers omit it.
 */
export function validateUploadFile(input: {
  filename: string;
  mimeType: string;
  size: number;
}): FileValidationResult {
  const filename = sanitizeOriginalFilename(input.filename);

  if (!filename) {
    return { valid: false, error: "Please choose a file with a valid filename." };
  }

  if (filename.length > 255) {
    return {
      valid: false,
      error: "Filename is too long. Please shorten it to 255 characters or less.",
    };
  }

  const ext = getFileExtension(filename);
  if (!isSupportedExtension(ext)) {
    return {
      valid: false,
      error:
        "Unsupported file format. Please upload PDF, JPG, JPEG, PNG, DOC, DOCX, XLS, or XLSX files.",
    };
  }

  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { valid: false, error: "The selected file appears to be empty." };
  }

  if (input.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File is too large. Maximum allowed size is ${MAX_FILE_SIZE_LABEL}.`,
    };
  }

  const normalizedMime = input.mimeType.trim().toLowerCase();
  const allowedMimesForExt = EXTENSION_TO_MIME_MAP[ext];

  if (
    normalizedMime &&
    normalizedMime !== "application/octet-stream" &&
    !allowedMimesForExt.includes(normalizedMime)
  ) {
    return {
      valid: false,
      error:
        "The file content type does not match its extension. Please upload a valid document.",
    };
  }

  const canonicalMimeType =
    normalizedMime && allowedMimesForExt.includes(normalizedMime)
      ? normalizedMime
      : allowedMimesForExt[0];

  return {
    valid: true,
    extension: ext,
    canonicalMimeType,
  };
}

/**
 * Resolves the document display name.
 * If the user leaves the optional display name blank, falls back to the original filename.
 */
export function resolveDisplayName(
  optionalName: string | null | undefined,
  originalFilename: string
): string {
  const cleaned = (optionalName ?? "").trim();
  if (cleaned.length > 0) {
    return cleaned;
  }
  return originalFilename.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
}

/**
 * Builds the downloaded filename using the current display name while preserving
 * the original file extension and removing characters invalid on device filesystems.
 */
export function buildDownloadFilename(
  displayName: string,
  originalFilename: string
): string {
  const ext = getFileExtension(originalFilename);
  const safeBase = displayName
    .replace(/[\u0000-\u001f/\\:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  if (!safeBase) {
    return originalFilename;
  }

  if (!ext) {
    return safeBase;
  }

  const suffix = `.${ext}`;
  if (safeBase.toLowerCase().endsWith(suffix)) {
    return safeBase;
  }

  return `${safeBase}${suffix}`;
}

/**
 * Sanitizes a filename solely for the object storage key segment while keeping
 * `original_filename` untouched in the database for downloads.
 */
export function sanitizeStorageSegment(filename: string): string {
  const base = filename
    .trim()
    .replace(/[/\\]+/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_");
  return base || "document";
}

/**
 * Builds the scoped, collision-free private storage path.
 */
export function buildDocumentStoragePath(params: {
  familyId: string;
  ownerProfileId: string;
  documentId: string;
  originalFilename: string;
}): string {
  const safeName = sanitizeStorageSegment(params.originalFilename);
  return `${params.familyId}/${params.ownerProfileId}/${params.documentId}/${safeName}`;
}

export function isPreviewableMimeType(mimeType: string): boolean {
  return PREVIEWABLE_MIME_TYPES.includes(mimeType.toLowerCase());
}

export function matchesFileCategory(
  mimeType: string,
  originalFilename: string,
  category: FileCategoryFilter
): boolean {
  if (category === "all") return true;
  const ext = getFileExtension(originalFilename);
  const mime = mimeType.toLowerCase();

  switch (category) {
    case "pdf":
      return mime === "application/pdf" || ext === "pdf";
    case "image":
      return (
        mime === "image/jpeg" ||
        mime === "image/png" ||
        ext === "jpg" ||
        ext === "jpeg" ||
        ext === "png"
      );
    case "word":
      return (
        mime === "application/msword" ||
        mime ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        ext === "doc" ||
        ext === "docx"
      );
    case "excel":
      return (
        mime === "application/vnd.ms-excel" ||
        mime ===
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
        ext === "xls" ||
        ext === "xlsx"
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Authorization Domain Policies (mirrored by PostgreSQL RLS & Storage rules) */
/* -------------------------------------------------------------------------- */

export function canViewDocument(
  actor: Pick<ProfileRecord, "id" | "family_id" | "role">,
  doc: Pick<DocumentRecord, "family_id" | "owner_profile_id"> & {
    is_shared_with_family?: boolean;
  }
): boolean {
  if (actor.family_id !== doc.family_id) {
    return false;
  }
  if (actor.role === "family") {
    return true;
  }
  return actor.id === doc.owner_profile_id || Boolean(doc.is_shared_with_family);
}

export function canUploadForOwner(
  actor: Pick<ProfileRecord, "id" | "family_id" | "role">,
  targetOwner: Pick<ProfileRecord, "id" | "family_id" | "role">,
  isSharedWithFamily = false
): boolean {
  if (actor.family_id !== targetOwner.family_id) {
    return false;
  }
  if (actor.role === "family") {
    if (targetOwner.role === "individual") {
      return true;
    }
    return targetOwner.id === actor.id && isSharedWithFamily;
  }
  return targetOwner.role === "individual" && actor.id === targetOwner.id;
}

export function canRenameDocument(
  actor: Pick<ProfileRecord, "id" | "family_id" | "role">,
  doc: Pick<DocumentRecord, "family_id" | "owner_profile_id">
): boolean {
  if (actor.family_id !== doc.family_id) {
    return false;
  }
  if (actor.role === "family") {
    return true;
  }
  return actor.id === doc.owner_profile_id;
}

/**
 * Common family accounts are strictly forbidden from deleting documents.
 * Individual accounts may delete only their own documents within their family.
 */
export function canDeleteDocument(
  actor: Pick<ProfileRecord, "id" | "family_id" | "role">,
  doc: Pick<DocumentRecord, "family_id" | "owner_profile_id">
): boolean {
  if (actor.role !== "individual") {
    return false;
  }
  if (actor.family_id !== doc.family_id) {
    return false;
  }
  return actor.id === doc.owner_profile_id;
}
