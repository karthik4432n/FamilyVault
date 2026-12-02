import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/permissions";
import {
  getAccessibleFamilyMembers,
  requireAuthenticatedApiContext,
} from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { NO_STORE_HEADERS } from "@/lib/security/request-guards";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { profile, supabase } = await requireAuthenticatedApiContext();
    const members = await getAccessibleFamilyMembers(profile, supabase);

    return NextResponse.json(
      {
        members: members.map((member) => ({
          id: member.id,
          full_name: member.full_name,
          role: member.role,
        })),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
