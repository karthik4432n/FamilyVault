import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { NO_STORE_HEADERS } from "@/lib/security/request-guards";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET() {
  const configured = isSupabaseConfigured();

  if (!configured) {
    return NextResponse.json(
      {
        status: "ok",
        service: "FamilyVault",
        supabaseConfigured: false,
        database: "unconfigured",
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  let databaseOk = false;
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("families")
      .select("id", { count: "exact", head: true })
      .limit(1);
    databaseOk = !error;
  } catch {
    databaseOk = false;
  }

  return NextResponse.json(
    {
      status: databaseOk ? "ok" : "degraded",
      service: "FamilyVault",
      supabaseConfigured: true,
      database: databaseOk ? "ok" : "error",
    },
    { status: databaseOk ? 200 : 503, headers: NO_STORE_HEADERS }
  );
}
