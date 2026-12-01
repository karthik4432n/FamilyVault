import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { NO_STORE_HEADERS } from "@/lib/security/request-guards";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const ctx = await getAuthenticatedContext();

  if (ctx.status === "unauthenticated") {
    return NextResponse.json(
      { error: "Not signed in." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (ctx.status === "missing_profile") {
    return NextResponse.json(
      { error: "Family profile not provisioned for this account." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      profile: {
        id: ctx.profile.id,
        family_id: ctx.profile.family_id,
        full_name: ctx.profile.full_name,
        role: ctx.profile.role,
        created_at: ctx.profile.created_at,
      },
      family: {
        id: ctx.family.id,
        name: ctx.family.name,
      },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
