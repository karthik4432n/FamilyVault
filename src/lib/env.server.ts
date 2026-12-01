import "server-only";

/**
 * Server-only accessor for the Supabase service role key.
 * Protected by `server-only` so it can never be bundled into client components.
 */
export function getServiceRoleKey(): string {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Set it in your server environment (.env.local) and never expose it to the client."
    );
  }

  return serviceRoleKey;
}
