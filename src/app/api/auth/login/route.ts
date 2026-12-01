import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/permissions";
import { isSupabaseConfigured } from "@/lib/env";
import {
  assertSameOrigin,
  checkLoginRateLimit,
  getClientRateLimitKey,
  NO_STORE_HEADERS,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
} from "@/lib/security/request-guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  loginCredentialsSchema,
  sanitizeRedirectPath,
} from "@/lib/validation/auth";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (error) {
    return toApiErrorResponse(error);
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Supabase is not configured yet. Please add your environment variables first.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = loginCredentialsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Please enter a valid email and password.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const rateKey = getClientRateLimitKey(request, parsed.data.email);
  const rateCheck = checkLoginRateLimit(rateKey);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many sign-in attempts. Please wait a few minutes and try again.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rateCheck.retryAfterSeconds),
        },
      }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    recordFailedLoginAttempt(rateKey);
    return NextResponse.json(
      { error: "Invalid email or password. Please check and try again." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // Ensure the authenticated user has a provisioned FamilyVault profile
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        error:
          "Your login is valid, but your family profile is not set up yet. Please contact your family administrator.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  resetLoginRateLimit(rateKey);

  return NextResponse.json(
    {
      ok: true,
      redirectTo: sanitizeRedirectPath(parsed.data.next),
      profile: {
        id: profile.id,
        full_name: profile.full_name,
        role: profile.role,
      },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
