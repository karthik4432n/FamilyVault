import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "FamilyVault",
      supabaseConfigured: isSupabaseConfigured(),
    },
    { status: 200 }
  );
}
