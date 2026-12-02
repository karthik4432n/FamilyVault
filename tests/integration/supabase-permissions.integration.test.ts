import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STORAGE_BUCKET_NAME } from "@/lib/constants";

/**
 * Live Supabase Integration Tests for Phase 4 Permissions, RLS, Triggers, and Storage Policies.
 *
 * Run against a real Supabase project with migrations 0001–0003 applied:
 *   npm run test:integration
 *
 * Requires:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   SUPABASE_SERVICE_ROLE_KEY
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

function assertSupabaseIntegrationEnv() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "Live Supabase credentials missing. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY before running npm run test:integration."
    );
  }
}

interface TestActor {
  email: string;
  password: string;
  authUserId: string;
  profileId: string;
  familyId: string;
  client: SupabaseClient;
}

describe("Live Supabase RLS, Trigger, and Storage Security Integration", () => {
  let adminClient: SupabaseClient;
  const createdUserIds: string[] = [];
  const createdFamilyIds: string[] = [];
  const createdStoragePaths: string[] = [];

  let familyAId: string;
  let familyBId: string;
  let dad: TestActor;
  let mom: TestActor;
  let commonFamily: TestActor;
  let externalMember: TestActor;

  const dadDocId = crypto.randomUUID();
  const momDocId = crypto.randomUUID();
  const familyUploadedMomDocId = crypto.randomUUID();

  async function provisionUser(params: {
    label: string;
    familyId: string;
    fullName: string;
    role: "individual" | "family";
  }): Promise<TestActor> {
    const suffix = crypto.randomBytes(6).toString("hex");
    const email = `fv-int-${params.label}-${suffix}@example.test`;
    const password = `FvTest!${crypto.randomBytes(8).toString("hex")}`;

    const { data: createdAuth, error: authErr } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authErr || !createdAuth.user) {
      throw new Error(`Failed creating test user: ${authErr?.message}`);
    }

    createdUserIds.push(createdAuth.user.id);

    const { data: profileRow, error: profileErr } = await adminClient
      .from("profiles")
      .insert({
        auth_user_id: createdAuth.user.id,
        family_id: params.familyId,
        full_name: params.fullName,
        role: params.role,
      })
      .select("id")
      .single();

    if (profileErr || !profileRow) {
      throw new Error(`Failed creating test profile: ${profileErr?.message}`);
    }

    const client = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error: signInErr } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr) {
      throw new Error(`Failed signing in test user: ${signInErr.message}`);
    }

    return {
      email,
      password,
      authUserId: createdAuth.user.id,
      profileId: profileRow.id,
      familyId: params.familyId,
      client,
    };
  }

  beforeAll(async () => {
    assertSupabaseIntegrationEnv();

    adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: famA, error: famAErr } = await adminClient
      .from("families")
      .insert({ name: "Integration Test Family A" })
      .select("id")
      .single();
    if (famAErr || !famA) throw new Error(famAErr?.message);
    familyAId = famA.id;
    createdFamilyIds.push(familyAId);

    const { data: famB, error: famBErr } = await adminClient
      .from("families")
      .insert({ name: "Integration Test Family B" })
      .select("id")
      .single();
    if (famBErr || !famB) throw new Error(famBErr?.message);
    familyBId = famB.id;
    createdFamilyIds.push(familyBId);

    dad = await provisionUser({
      label: "dad",
      familyId: familyAId,
      fullName: "Dad",
      role: "individual",
    });
    mom = await provisionUser({
      label: "mom",
      familyId: familyAId,
      fullName: "Mom",
      role: "individual",
    });
    commonFamily = await provisionUser({
      label: "family",
      familyId: familyAId,
      fullName: "Family Account",
      role: "family",
    });
    externalMember = await provisionUser({
      label: "external",
      familyId: familyBId,
      fullName: "External User",
      role: "individual",
    });
  });

  afterAll(async () => {
    if (!adminClient) return;

    if (createdStoragePaths.length > 0) {
      await adminClient.storage
        .from(STORAGE_BUCKET_NAME)
        .remove(createdStoragePaths);
    }

    for (const famId of createdFamilyIds) {
      await adminClient.from("families").delete().eq("id", famId);
    }

    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId);
    }
  });

  it("enforces individual upload ownership & storage scoping while blocking spoofing", async () => {
    const dadPath = `${familyAId}/${dad.profileId}/${dadDocId}/dad-passport.pdf`;
    createdStoragePaths.push(dadPath);

    // Dad uploads bytes to his own scoped storage path
    const { error: uploadErr } = await dad.client.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(dadPath, new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        contentType: "application/pdf",
      });
    expect(uploadErr).toBeNull();

    // Dad inserts his own document metadata
    const { error: insertErr } = await dad.client.from("documents").insert({
      id: dadDocId,
      family_id: familyAId,
      owner_profile_id: dad.profileId,
      uploaded_by: dad.profileId,
      original_filename: "dad-passport.pdf",
      display_name: "Dad Passport",
      storage_path: dadPath,
      mime_type: "application/pdf",
      file_size: 4,
    });
    expect(insertErr).toBeNull();

    // Dad attempts to spoof owner_profile_id = mom.profileId -> MUST fail RLS
    const spoofDocId = crypto.randomUUID();
    const { error: spoofDbErr } = await dad.client.from("documents").insert({
      id: spoofDocId,
      family_id: familyAId,
      owner_profile_id: mom.profileId,
      uploaded_by: dad.profileId,
      original_filename: "spoof.pdf",
      display_name: "Spoof",
      storage_path: `${familyAId}/${mom.profileId}/${spoofDocId}/spoof.pdf`,
      mime_type: "application/pdf",
      file_size: 4,
    });
    expect(spoofDbErr).not.toBeNull();

    // Dad attempts to upload directly to Mom's storage prefix -> MUST fail Storage RLS
    const { error: spoofStorageErr } = await dad.client.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(
        `${familyAId}/${mom.profileId}/${spoofDocId}/spoof.pdf`,
        new Uint8Array([1, 2, 3]),
        { contentType: "application/pdf" }
      );
    expect(spoofStorageErr).not.toBeNull();
  });

  it("isolates individual accounts from other members and other families", async () => {
    // Mom creates her own document with valid PNG signature
    const momPath = `${familyAId}/${mom.profileId}/${momDocId}/mom-id.png`;
    createdStoragePaths.push(momPath);

    const { error: momUploadErr } = await mom.client.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(
        momPath,
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        {
          contentType: "image/png",
        }
      );
    expect(momUploadErr).toBeNull();

    const { error: momInsertErr } = await mom.client.from("documents").insert({
      id: momDocId,
      family_id: familyAId,
      owner_profile_id: mom.profileId,
      uploaded_by: mom.profileId,
      original_filename: "mom-id.png",
      display_name: "Mom ID",
      storage_path: momPath,
      mime_type: "image/png",
      file_size: 4,
    });
    expect(momInsertErr).toBeNull();

    // Mom cannot read Dad's document row
    const { data: momReadDad } = await mom.client
      .from("documents")
      .select("id")
      .eq("id", dadDocId);
    expect(momReadDad).toEqual([]);

    // Mom cannot rename or delete Dad's document row
    const { data: momUpdateDad } = await mom.client
      .from("documents")
      .update({ display_name: "Hacked" })
      .eq("id", dadDocId)
      .select("id");
    expect(momUpdateDad).toEqual([]);

    const { data: momDeleteDad } = await mom.client
      .from("documents")
      .delete()
      .eq("id", dadDocId)
      .select("id");
    expect(momDeleteDad).toEqual([]);

    // Mom cannot download Dad's storage object
    const dadPath = `${familyAId}/${dad.profileId}/${dadDocId}/dad-passport.pdf`;
    const { data: momDownloadDad, error: momDownloadErr } =
      await mom.client.storage.from(STORAGE_BUCKET_NAME).download(dadPath);
    expect(momDownloadDad).toBeNull();
    expect(momDownloadErr).not.toBeNull();

    // External Family B user cannot read Family A documents or storage
    const { data: extRead } = await externalMember.client
      .from("documents")
      .select("id")
      .eq("family_id", familyAId);
    expect(extRead).toEqual([]);

    const { data: extDownload, error: extDownloadErr } =
      await externalMember.client.storage
        .from(STORAGE_BUCKET_NAME)
        .download(dadPath);
    expect(extDownload).toBeNull();
    expect(extDownloadErr).not.toBeNull();
  });

  it("allows common family account to view, upload for any member, rename, and download, while strictly denying delete", async () => {
    // Common account views both Dad and Mom documents
    const { data: allDocs, error: listErr } = await commonFamily.client
      .from("documents")
      .select("id");
    expect(listErr).toBeNull();
    const ids = (allDocs ?? []).map((d) => d.id);
    expect(ids).toContain(dadDocId);
    expect(ids).toContain(momDocId);

    // Common account uploads a document assigned to Mom
    const famMomPath = `${familyAId}/${mom.profileId}/${familyUploadedMomDocId}/insurance.pdf`;
    createdStoragePaths.push(famMomPath);

    const { error: famUploadErr } = await commonFamily.client.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(famMomPath, new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        contentType: "application/pdf",
      });
    expect(famUploadErr).toBeNull();

    const { error: famInsertErr } = await commonFamily.client
      .from("documents")
      .insert({
        id: familyUploadedMomDocId,
        family_id: familyAId,
        owner_profile_id: mom.profileId,
        uploaded_by: commonFamily.profileId,
        original_filename: "insurance.pdf",
        display_name: "Mom Insurance",
        storage_path: famMomPath,
        mime_type: "application/pdf",
        file_size: 4,
      });
    expect(famInsertErr).toBeNull();

    // Common account renames Dad's document
    const { data: renamedDoc, error: renameErr } = await commonFamily.client
      .from("documents")
      .update({ display_name: "Dad Passport Verified" })
      .eq("id", dadDocId)
      .select("display_name")
      .single();
    expect(renameErr).toBeNull();
    expect(renamedDoc?.display_name).toBe("Dad Passport Verified");

    // Common account attempts DELETE on Dad's document at DB level -> MUST fail/return 0 rows
    const { data: deletedRows } = await commonFamily.client
      .from("documents")
      .delete()
      .eq("id", dadDocId)
      .select("id");
    expect(deletedRows ?? []).toEqual([]);

    // Common account attempts DELETE on Storage object -> MUST fail/remove nothing
    const dadPath = `${familyAId}/${dad.profileId}/${dadDocId}/dad-passport.pdf`;
    const { data: removedStorage } = await commonFamily.client.storage
      .from(STORAGE_BUCKET_NAME)
      .remove([dadPath]);
    expect(removedStorage ?? []).toEqual([]);

    // Confirm Dad's document still exists after common account delete attempt
    const { data: stillExists } = await dad.client
      .from("documents")
      .select("id")
      .eq("id", dadDocId)
      .single();
    expect(stillExists?.id).toBe(dadDocId);
  });

  it("prevents users from elevating their own role or changing family_id", async () => {
    const { error: escalateErr } = await dad.client
      .from("profiles")
      .update({ role: "family" })
      .eq("id", dad.profileId);
    expect(escalateErr).not.toBeNull();

    const { error: crossFamErr } = await dad.client
      .from("profiles")
      .update({ family_id: familyBId })
      .eq("id", dad.profileId);
    expect(crossFamErr).not.toBeNull();

    // Verify role & family_id remained untouched
    const { data: verifiedProfile } = await dad.client
      .from("profiles")
      .select("role, family_id")
      .eq("id", dad.profileId)
      .single();
    expect(verifiedProfile?.role).toBe("individual");
    expect(verifiedProfile?.family_id).toBe(familyAId);
  });

  it("allows individual member to delete their own document and storage object", async () => {
    const dadPath = `${familyAId}/${dad.profileId}/${dadDocId}/dad-passport.pdf`;

    const { data: deletedRow, error: delDbErr } = await dad.client
      .from("documents")
      .delete()
      .eq("id", dadDocId)
      .select("id");
    expect(delDbErr).toBeNull();
    expect(deletedRow).toHaveLength(1);

    const { data: deletedStorage, error: delStorageErr } =
      await dad.client.storage.from(STORAGE_BUCKET_NAME).remove([dadPath]);
    expect(delStorageErr).toBeNull();
    expect(deletedStorage).toHaveLength(1);
  });

  it("allows shared family documents uploaded for All Family Members to be viewed and downloaded by all members of the same family only", async () => {
    const sharedDocId = crypto.randomUUID();
    const sharedPath = `${familyAId}/${commonFamily.profileId}/${sharedDocId}/family-ration-card.pdf`;
    createdStoragePaths.push(sharedPath);

    const { error: uploadErr } = await commonFamily.client.storage
      .from(STORAGE_BUCKET_NAME)
      .upload(
        sharedPath,
        new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]),
        { contentType: "application/pdf" }
      );
    expect(uploadErr).toBeNull();

    const { error: insertErr } = await commonFamily.client
      .from("documents")
      .insert({
        id: sharedDocId,
        family_id: familyAId,
        owner_profile_id: commonFamily.profileId,
        uploaded_by: commonFamily.profileId,
        original_filename: "family-ration-card.pdf",
        display_name: "Family Ration Card",
        storage_path: sharedPath,
        mime_type: "application/pdf",
        file_size: 8,
        is_shared_with_family: true,
      });
    expect(insertErr).toBeNull();

    // Both Dad and Mom can read and download the shared document
    const { data: dadRead } = await dad.client
      .from("documents")
      .select("id")
      .eq("id", sharedDocId);
    expect(dadRead).toHaveLength(1);

    const { data: momDownload, error: momDownloadErr } = await mom.client.storage
      .from(STORAGE_BUCKET_NAME)
      .download(sharedPath);
    expect(momDownloadErr).toBeNull();
    expect(momDownload).not.toBeNull();

    // Dad and Mom cannot rename or delete the shared family-account document
    const { data: dadRename } = await dad.client
      .from("documents")
      .update({ display_name: "Tampered" })
      .eq("id", sharedDocId)
      .select("id");
    expect(dadRename).toEqual([]);

    const { data: dadDelete } = await dad.client
      .from("documents")
      .delete()
      .eq("id", sharedDocId)
      .select("id");
    expect(dadDelete).toEqual([]);

    // External Family B member cannot read or download Family A's shared document
    const { data: extRead } = await externalMember.client
      .from("documents")
      .select("id")
      .eq("id", sharedDocId);
    expect(extRead).toEqual([]);
  });
});
