import { NextResponse } from "next/server";
import {
  chatJSONWithMeta,
  getConfiguredProviders,
  getLLMProviderChain,
  getModel,
  getProvider,
  getSTTModel,
  getSTTProvider,
  getSTTProviderChain,
  isConfigured,
} from "@/lib/llm";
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

  const llmChain = getLLMProviderChain();
  const sttChain = getSTTProviderChain().map((p) => `${p}:${getSTTModel(p)}`);
  const configuredProviders = getConfiguredProviders();

  let llm_ok: boolean | undefined;
  let llm_error: string | undefined;
  let deep_provider: string | undefined;
  let deep_model: string | undefined;

  if (deep) {
    if (!isConfigured()) {
      llm_ok = false;
      llm_error = "Chưa cấu hình API key cho bất kỳ provider nào trong chuỗi LLM";
    } else {
      try {
        const res = await chatJSONWithMeta<{ ok?: boolean }>(
          'Chỉ trả về JSON {"ok": true}',
          "ping"
        );
        llm_ok = true;
        deep_provider = res.provider;
        deep_model = res.model;
      } catch (err) {
        llm_ok = false;
        llm_error = err instanceof Error ? err.message : "Lỗi kết nối LLM";
      }
    }
  }

  const commitRaw = (process.env.VERCEL_GIT_COMMIT_SHA || "").trim();
  const commit = commitRaw ? commitRaw.slice(0, 7) : "local";
  const env = (process.env.VERCEL_ENV || "").trim() || "local";

  return NextResponse.json({
    ok: true,
    commit,
    env,
    provider: getProvider(),
    model: getModel(),
    stt_provider: getSTTProvider(),
    stt_model: getSTTModel(),
    llm_configured: isConfigured(),
    supabase: Boolean(sb),
    supabase_ok,
    ...(supabase_error ? { supabase_error } : {}),
    supabase_fallback_active: isSupabaseFallbackActive(),
    ...(deep
      ? {
          llm_ok,
          ...(deep_provider ? { deep_provider } : {}),
          ...(deep_model ? { deep_model } : {}),
          ...(llm_error ? { llm_error } : {}),
          llm_chain: llmChain,
          stt_chain: sttChain,
          configured_providers: configuredProviders,
        }
      : {}),
  });
}
