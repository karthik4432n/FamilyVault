import type {
  DocumentWithOwner,
  FamilyRecord,
  ProfileRecord,
  UserRole,
} from "@/types/database";

/**
 * Clearly isolated visual preview data used ONLY in Phase 2 when Supabase
 * environment variables are not yet configured.
 * Replaced automatically by real Supabase Auth + PostgreSQL data in Phase 3+.
 */

export const PREVIEW_FAMILY: FamilyRecord = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Our Family Vault",
  created_at: "2026-01-01T00:00:00Z",
};

export const PREVIEW_MEMBERS: readonly ProfileRecord[] = [
  {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
    auth_user_id: "preview-auth-dad",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Dad",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2",
    auth_user_id: "preview-auth-mom",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Mom",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3",
    auth_user_id: "preview-auth-karthik",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Karthik",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4",
    auth_user_id: "preview-auth-sister",
    family_id: PREVIEW_FAMILY.id,
    full_name: "Sister",
    role: "individual",
    created_at: "2026-01-01T00:00:00Z",
  },
];

export const PREVIEW_COMMON_ACCOUNT: ProfileRecord = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9",
  auth_user_id: "preview-auth-family",
  family_id: PREVIEW_FAMILY.id,
  full_name: "Family Account",
  role: "family",
  created_at: "2026-01-01T00:00:00Z",
};

const ALL_PREVIEW_DOCUMENTS: readonly DocumentWithOwner[] = [
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd1",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Passport_Renewal_2026.pdf",
    display_name: "Dad Passport Renewal 2026",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-dddd-dddd-ddddddddddd1/Passport_Renewal_2026.pdf`,
    mime_type: "application/pdf",
    file_size: 1_840_000,
    created_at: "2026-11-28T10:15:00Z",
    updated_at: "2026-11-28T10:15:00Z",
    owner_name: "Dad",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd2",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[1].id,
    uploaded_by: PREVIEW_COMMON_ACCOUNT.id,
    original_filename: "Mom_Health_Insurance_Card.png",
    display_name: "Mom Health Insurance Card",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[1].id}/dddddddd-dddd-dddd-dddd-ddddddddddd2/Mom_Health_Insurance_Card.png`,
    mime_type: "image/png",
    file_size: 920_000,
    created_at: "2026-11-25T16:40:00Z",
    updated_at: "2026-11-25T16:40:00Z",
    owner_name: "Mom",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd3",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Car_Registration_RC.jpg",
    display_name: "Family Car Registration",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-dddd-dddd-ddddddddddd3/Car_Registration_RC.jpg`,
    mime_type: "image/jpeg",
    file_size: 1_250_000,
    created_at: "2026-11-20T09:10:00Z",
    updated_at: "2026-11-20T09:10:00Z",
    owner_name: "Dad",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd4",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[2].id,
    uploaded_by: PREVIEW_MEMBERS[2].id,
    original_filename: "University_Transcript_Final.pdf",
    display_name: "Karthik Degree Transcript",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[2].id}/dddddddd-dddd-dddd-dddd-ddddddddddd4/University_Transcript_Final.pdf`,
    mime_type: "application/pdf",
    file_size: 2_410_000,
    created_at: "2026-11-15T14:20:00Z",
    updated_at: "2026-11-15T14:20:00Z",
    owner_name: "Karthik",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd5",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[1].id,
    uploaded_by: PREVIEW_MEMBERS[1].id,
    original_filename: "Property_Tax_Receipt_2026.docx",
    display_name: "Home Property Tax Receipt",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[1].id}/dddddddd-dddd-dddd-dddd-ddddddddddd5/Property_Tax_Receipt_2026.docx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 465_000,
    created_at: "2026-11-10T11:05:00Z",
    updated_at: "2026-11-10T11:05:00Z",
    owner_name: "Mom",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd6",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[3].id,
    uploaded_by: PREVIEW_COMMON_ACCOUNT.id,
    original_filename: "Vaccination_Record_Summary.xlsx",
    display_name: "Sister Immunization Record",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[3].id}/dddddddd-dddd-dddd-dddd-ddddddddddd6/Vaccination_Record_Summary.xlsx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    file_size: 318_000,
    created_at: "2026-11-04T08:30:00Z",
    updated_at: "2026-11-04T08:30:00Z",
    owner_name: "Sister",
  },
  {
    id: "dddddddd-dddd-dddd-dddd-ddddddddddd7",
    family_id: PREVIEW_FAMILY.id,
    owner_profile_id: PREVIEW_MEMBERS[0].id,
    uploaded_by: PREVIEW_MEMBERS[0].id,
    original_filename: "Home_Loan_Schedule_2026.xlsx",
    display_name: "Home Loan Payment Schedule",
    storage_path: `${PREVIEW_FAMILY.id}/${PREVIEW_MEMBERS[0].id}/dddddddd-dddd-dddd-dddd-ddddddddddd7/Home_Loan_Schedule_2026.xlsx`,
    mime_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    file_size: 512_000,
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
}

export function resolvePreviewRole(viewParam?: string | string[]): UserRole {
  return viewParam === "family" ? "family" : "individual";
}

/**
 * Returns the visual preview workspace state scoped strictly to the chosen preview role.
 * Individual view shows ONLY Dad's documents; Common Family view shows all family documents.
 */
export function getPreviewWorkspaceState(
  previewRole: UserRole = "individual"
): WorkspaceViewState {
  const isFamily = previewRole === "family";
  const activeProfile = isFamily ? PREVIEW_COMMON_ACCOUNT : PREVIEW_MEMBERS[0];

  const scopedDocuments = isFamily
    ? [...ALL_PREVIEW_DOCUMENTS]
    : ALL_PREVIEW_DOCUMENTS.filter(
        (doc) => doc.owner_profile_id === activeProfile.id
      );

  return {
    isPreviewMode: true,
    family: PREVIEW_FAMILY,
    profile: activeProfile,
    familyMembers: isFamily ? [...PREVIEW_MEMBERS] : [activeProfile],
    documents: scopedDocuments,
  };
}
