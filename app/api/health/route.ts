import { NextResponse } from "next/server";
import { chatJSON, getModel, getProvider, isConfigured } from "@/lib/llm";
import { isSupabaseFallbackActive, sb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const deep = url.searchParams.get("deep") === "1";

  let supabase_ok = false;
  let supabase_error: string | undefined;

  if (!sb) {
    supabase_error = "Chưa cấu hình SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY";
  } else {
    try {
      const { error } = await sb.from("wallets").select("user_id").limit(1);
      if (error) {
        supabase_ok = false;
        supabase_error = error.message;
      } else {
        supabase_ok = true;
      }
    } catch (err) {
      supabase_ok = false;
      supabase_error = err instanceof Error ? err.message : "Lỗi kết nối Supabase";
    }
  }

  let llm_ok: boolean | undefined;
  let llm_error: string | undefined;

  if (deep) {
    if (!isConfigured()) {
      llm_ok = false;
      llm_error = "Chưa cấu hình API key cho provider hiện tại";
    } else {
      try {
        await chatJSON<{ ok?: boolean }>(
          'Chỉ trả về JSON {"ok": true}',
          "ping"
        );
        llm_ok = true;
      } catch (err) {
        llm_ok = false;
        llm_error = err instanceof Error ? err.message : "Lỗi kết nối LLM";
      }
    }
  }

  return NextResponse.json({
    ok: true,
    provider: getProvider(),
    model: getModel(),
    llm_configured: isConfigured(),
    supabase: Boolean(sb),
    supabase_ok,
    ...(supabase_error ? { supabase_error } : {}),
    supabase_fallback_active: isSupabaseFallbackActive(),
    ...(deep ? { llm_ok, ...(llm_error ? { llm_error } : {}) } : {}),
  });
}
