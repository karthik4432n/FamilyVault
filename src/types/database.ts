export type UserRole = "individual" | "family";

export type SupportedExtension =
  | "pdf"
  | "jpg"
  | "jpeg"
  | "png"
  | "doc"
  | "docx"
  | "xls"
  | "xlsx";

export type FileCategoryFilter = "all" | "pdf" | "image" | "word" | "excel";

export interface FamilyRecord {
  id: string;
  name: string;
  created_at: string;
}

export interface ProfileRecord {
  id: string;
  auth_user_id: string;
  family_id: string;
  full_name: string;
  role: UserRole;
  created_at: string;
}

export interface DocumentRecord {
  id: string;
  family_id: string;
  owner_profile_id: string;
  uploaded_by: string;
  original_filename: string;
  display_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  is_shared_with_family: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentWithOwner extends DocumentRecord {
  owner_name: string;
}

export interface SignedDocumentUrlResponse {
  url: string;
  expiresAt: number;
  ttlSeconds: number;
  filename: string;
  mimeType: string;
}

export interface BatchSignedUrlsResponse {
  urls: Record<string, SignedDocumentUrlResponse>;
}

export interface SignedUploadUrlResponse {
  documentId: string;
  storagePath: string;
  token: string;
  signedUrl: string;
  ownerProfileId: string;
  ownerName: string;
  isSharedWithFamily: boolean;
  originalFilename: string;
  displayName: string;
  mimeType: string;
  fileSize: number;
}

export interface FinalizeUploadPayload {
  documentId: string;
  storagePath: string;
  originalFilename: string;
  displayName?: string;
  mimeType: string;
  fileSize: number;
  ownerProfileId?: string;
  shareWithFamily?: boolean;
}
