import "server-only";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeRedirectPath } from "@/lib/validation/auth";
import type { FamilyRecord, ProfileRecord } from "@/types/database";

export { sanitizeRedirectPath };

export type AuthContextResult =
  | { status: "unauthenticated" }
  | { status: "missing_profile"; user: User }
  | {
      status: "authenticated";
      user: User;
      profile: ProfileRecord;
      family: FamilyRecord;
      supabase: SupabaseClient;
    };

export class UnauthorizedError extends Error {
  readonly statusCode: number;

  constructor(message = "Please sign in to continue.", statusCode = 401) {
    super(message);
    this.name = "UnauthorizedError";
    this.statusCode = statusCode;
  }
}

/**
 * Verifies the active Supabase Auth user via `auth.getUser()` (never trusting
 * unverified cookies alone) and loads their profile and family record under RLS.
 */
export async function getAuthenticatedContext(): Promise<AuthContextResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "unauthenticated" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, auth_user_id, family_id, full_name, role, created_at")
    .eq("auth_user_id", user.id)
    .maybeSingle<ProfileRecord>();

  if (profileError || !profile) {
    return { status: "missing_profile", user };
  }

  const { data: family, error: familyError } = await supabase
    .from("families")
    .select("id, name, created_at")
    .eq("id", profile.family_id)
    .maybeSingle<FamilyRecord>();

  if (familyError || !family) {
    return { status: "missing_profile", user };
  }

  return {
    status: "authenticated",
    user,
    profile,
    family,
    supabase,
  };
}

/**
 * Enforces an authenticated user with a provisioned family profile for Server Components.
 */
export async function requireAuthenticatedPageContext() {
  const ctx = await getAuthenticatedContext();

  if (ctx.status === "unauthenticated") {
    redirect("/login");
  }

  if (ctx.status === "missing_profile") {
    redirect("/setup?reason=profile-missing");
  }

  return ctx;
}

/**
 * Enforces an authenticated user with a provisioned family profile for API Route Handlers.
 */
export async function requireAuthenticatedApiContext() {
  const ctx = await getAuthenticatedContext();

  if (ctx.status === "unauthenticated") {
    throw new UnauthorizedError("Please sign in to access FamilyVault.", 401);
  }

  if (ctx.status === "missing_profile") {
    throw new UnauthorizedError(
      "Your account is not linked to a family profile yet.",
      403
    );
  }

  return ctx;
}

/**
 * Returns the family member profiles visible to the authenticated account.
 * Individual users only ever receive their own profile; common family accounts
 * receive all individual members within their family.
 */
export async function getAccessibleFamilyMembers(
  profile: ProfileRecord,
  existingSupabase?: SupabaseClient
): Promise<ProfileRecord[]> {
  if (profile.role === "individual") {
    return [profile];
  }

  const supabase = existingSupabase ?? (await createSupabaseServerClient());
  const { data, error } = await supabase
    .from("profiles")
    .select("id, auth_user_id, family_id, full_name, role, created_at")
    .eq("family_id", profile.family_id)
    .eq("role", "individual")
    .order("full_name", { ascending: true });

  if (error || !data) {
    throw new Error("Unable to load family members.");
  }

  return data as ProfileRecord[];
}
