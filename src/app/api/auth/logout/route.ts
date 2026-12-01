import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/permissions";
import { isSupabaseConfigured } from "@/lib/env";
import {
  assertSameOrigin,
  NO_STORE_HEADERS,
} from "@/lib/security/request-guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (error) {
    return toApiErrorResponse(error);
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("application/json")) {
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl, { status: 303 });
}
