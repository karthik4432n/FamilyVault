import type {
  DocumentWithOwner,
  FamilyRecord,
  ProfileRecord,
  SignedDocumentUrlResponse,
  UserRole,
} from "@/types/database";

/**
 * Clearly isolated visual preview data used ONLY when Supabase
 * environment variables are not yet configured.
 */

export const PREVIEW_FAMILY: FamilyRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Our Family Vault",
  created_at: "2026-01-01T00:00:00Z",
};

export const PREVIEW_MEMBERS: readonly ProfileRecord[] = [
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    auth_user_id: "preview-auth-dad",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Dad",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    auth_user_id: "preview-auth-mom",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Mom",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
    auth_user_id: "preview-auth-karthik",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Karthik",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
    auth_user_id: "preview-auth-sister",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Sister",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
];

export const PREVIEW_COMMON_ACCOUNT: ProfileRecord = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
  auth_user_id: "preview-auth-family",
  family_id: PREVIEW_FAMILY.id,
  full_name: "Family Account",
  role: "family",
  created_at: "2026-01-01T00:00:00Z",
};

const ALL_PREVIEW_DOCUMENTS: readonly DocumentWithOwner[] = [
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Passport_Renewal_2026.pdf",
    display_name: "Dad Passport Renewal 2026",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd1/Passport_Renewal_2026.pdf`,
    mime_type: "application/pdf",
    file_size: 1_840_000,
    is_shared_with_family: false,
    created_at: "2026-11-28T10:15:00Z",
    updated_at: "2026-11-28T10:15:00Z",
    owner_name: "Dad",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[1].id,
    uploaded_by: PREVIEW_COMMON_ACCOUNT.id,
    original_filename: "Mom_Health_Insurance_Card.png",
    display_name: "Mom Health Insurance Card",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[1].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd2/Mom_Health_Insurance_Card.png`,
    mime_type: "image/png",
    file_size: 920_000,
    is_shared_with_family: false,
    created_at: "2026-11-25T16:40:00Z",
    updated_at: "2026-11-25T16:40:00Z",
    owner_name: "Mom",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Car_Registration_RC.jpg",
    display_name: "Family Car Registration",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd3/Car_Registration_RC.jpg`,
    mime_type: "image/jpeg",
    file_size: 1_250_000,
    is_shared_with_family: false,
    created_at: "2026-11-20T09:10:00Z",
    updated_at: "2026-11-20T09:10:00Z",
    owner_name: "Dad",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[2].id,
    uploaded_by: PREVIEW_MEMBERS[2].id,
    original_filename: "University_Transcript_Final.pdf",
    display_name: "Karthik Degree Transcript",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[2].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd4/University_Transcript_Final.pdf`,
    mime_type: "application/pdf",
    file_size: 2_410_000,
    is_shared_with_family: false,
    created_at: "2026-11-15T14:20:00Z",
    updated_at: "2026-11-15T14:20:00Z",
    owner_name: "Karthik",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd5",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[1].id,
    uploaded_by: PREVIEW_MEMBERS[1].id,
    original_filename: "Property_Tax_Receipt_2026.docx",
    display_name: "Home Property Tax Receipt",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[1].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd5/Property_Tax_Receipt_2026.docx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 465_000,
    is_shared_with_family: false,
    created_at: "2026-11-10T11:05:00Z",
    updated_at: "2026-11-10T11:05:00Z",
    owner_name: "Mom",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd6",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[3].id,
    uploaded_by: PREVIEW_COMMON_ACCOUNT.id,
    original_filename: "Vaccination_Record_Summary.xlsx",
    display_name: "Sister Immunization Record",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[3].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd6/Vaccination_Record_Summary.xlsx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    file_size: 318_000,
    is_shared_with_family: false,
    created_at: "2026-11-04T08:30:00Z",
    updated_at: "2026-11-04T08:30:00Z",
    owner_name: "Sister",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd7",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Home_Loan_Schedule_2026.xlsx",
    display_name: "Home Loan Payment Schedule",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-4ddd-8ddd-ddddddddddd7/Home_Loan_Schedule_2026.xlsx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    file_size: 512_000,
    is_shared_with_family: false,
    created_at: "2026-10-29T13:00:00Z",
    updated_at: "2026-10-29T13:00:00Z",
    owner_name: "Dad",
  },
];

export interface WorkspaceViewState {
  isPreviewMode: boolean;
  family: FamilyRecord;
  profile: ProfileRecord;
  familyMembers: ProfileRecord[];
  documents: DocumentWithOwner[];
  initialThumbnailUrls?: Record<string, SignedDocumentUrlResponse>;
}

export function resolvePreviewRole(viewParam?: string | string[]): UserRole {
  return viewParam === "family" ? "family" : "individual";
}

export function getPreviewWorkspaceState(
  previewRole: UserRole = "individual"
): WorkspaceViewState {
  const isFamily = previewRole === "family";
  const activeProfile = isFamily ? PREVIEW_COMMON_ACCOUNT : PREVIEW_MEMBERS[0];

  const scopedDocuments = isFamily
    ? [...ALL_PREVIEW_DOCUMENTS]
    : ALL_PREVIEW_DOCUMENTS.filter(
        (doc) =>
          doc.owner_profile_id === activeProfile.id ||
          doc.is_shared_with_family
      );

  return {
    isPreviewMode: true,
    family: PREVIEW_FAMILY,
    profile: activeProfile,
    familyMembers: isFamily ? [...PREVIEW_MEMBERS] : [activeProfile],
    documents: scopedDocuments,
  };
}
