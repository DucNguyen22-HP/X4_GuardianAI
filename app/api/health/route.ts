import { NextResponse } from "next/server";
import { getModel, getProvider, isConfigured } from "@/lib/llm";
import { sb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    provider: getProvider(),
    model: getModel(),
    llm_configured: isConfigured(),
    supabase: Boolean(sb),
  });
}
