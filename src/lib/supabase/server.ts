import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "@/lib/env";
import { getServiceRoleKey } from "@/lib/env.server";

/**
 * Request-scoped Supabase client bound to the authenticated user's cookies.
 * Enforces PostgreSQL RLS and Storage policies on every query.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = getPublicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot mutate cookies directly; proxy.ts handles refreshes.
        }
      },
    },
  });
}

/**
 * Privileged server-only admin client.
 * Use ONLY for explicitly authorized backend operations that cannot run under
 * standard user context (never for bypassing family/delete authorization rules).
 */
export function createSupabaseAdminClient() {
  const { url } = getPublicSupabaseEnv();
  const serviceRoleKey = getServiceRoleKey();

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
