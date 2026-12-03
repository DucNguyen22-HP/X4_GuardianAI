import { NextResponse } from "next/server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { AnalyzeRequest, AnalyzeResponse } from "@/lib/types";
import { chatJSONWithMeta, LLMError, transcribe } from "@/lib/llm";
import {
  findSimilarCommunityScenario,
  SCENARIO_MATCH_MIN_BASE_RISK,
  SCENARIO_MATCH_STRONG,
  SCENARIO_MATCH_THRESHOLD,
} from "@/lib/scenario-match";
import { sb } from "@/lib/store";
import { saveTransactionAnalysis } from "@/lib/transactions";
import { ANALYZE_PROMPT_VERSION, ANALYZE_RESPONSE_SCHEMA, ANALYZE_SYSTEM_PROMPT, SCAM_TYPES } from "@/prompts/analyze";
import { AuthorizationError, requireAuthenticatedUser, requireTransactionAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_TRANSCRIPT_CHARS = 5000;
const SAFE_ID_RE = /^[A-Za-z0-9_-]+$/;

interface RawLLMAnalyzeResult {
  signals?: {
    urgency?: unknown;
    legal_threat?: unknown;
    isolation?: unknown;
    transfer_demand?: unknown;
  };
  evidence_quotes?: unknown;
  scam_type?: unknown;
}

function clampSignal(val: unknown): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(25, Math.round(n)));
}

function normalizeForMatch(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function filterEvidenceQuotes(quotes: unknown, transcript: string): string[] {
  if (!Array.isArray(quotes)) return [];
  const normTranscript = normalizeForMatch(transcript);
  const kept: string[] = [];

  for (const q of quotes) {
    if (typeof q !== "string") continue;
    const trimmed = q.trim();
    if (!trimmed) continue;
    if (normTranscript.includes(normalizeForMatch(trimmed))) {
      kept.push(trimmed);
      if (kept.length >= 4) break;
    }
  }
  return kept;
}

function normalizeScamType(raw: unknown, riskScore: number): string {
  if (typeof raw === "string") {
    const found = SCAM_TYPES.find((t) => t === raw.trim());
    if (found) return found;
  }
  return riskScore >= 40 ? "Khác" : "Không lừa đảo";
}

async function applyCommunityMatch(
  base: AnalyzeResponse,
  transactionId: string | undefined,
  noMatch: boolean
): Promise<AnalyzeResponse> {
  if (noMatch) return base;
  try {
    const matched = await findSimilarCommunityScenario(base.transcript, transactionId);
    if (!matched) return base;

    const qualifiesMedium =
      matched.similarity >= SCENARIO_MATCH_THRESHOLD &&
      base.risk_score >= SCENARIO_MATCH_MIN_BASE_RISK;
    const qualifiesStrong = matched.similarity >= SCENARIO_MATCH_STRONG;

    if (!qualifiesMedium && !qualifiesStrong) {
      return base;
    }

    const nextRisk = Math.max(base.risk_score, 80);
    const shouldOverrideType =
      (base.scam_type === "Không lừa đảo" || base.scam_type === "Khác") &&
      qualifiesStrong;
    const nextScamType = shouldOverrideType ? matched.scam_type : base.scam_type;

    return {
      ...base,
      risk_score: nextRisk,
      scam_type: nextScamType,
      similar_scenario: matched,
    };
  } catch (err) {
    console.warn("[/api/analyze] scenario match warning:", err instanceof Error ? err.message : String(err));
    return base;
  }
}

async function readScenarioTranscript(sampleId: string): Promise<string | null> {
  if (!SAFE_ID_RE.test(sampleId)) return null;
  const filePath = path.join(process.cwd(), "data", "scenarios", `${sampleId}.json`);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const json = JSON.parse(raw) as { spoken_script?: string; message_example?: string };
    const text = (json.spoken_script || json.message_example || "").trim();
    return text || null;
  } catch {
    return null;
  }
}

async function readFallbackResponse(sampleId: string): Promise<AnalyzeResponse | null> {
  if (!SAFE_ID_RE.test(sampleId)) return null;
  const filePath = path.join(process.cwd(), "data", "fallback", `${sampleId}.json`);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as AnalyzeResponse;
    return { ...parsed, fallback: true };
  } catch {
    return null;
  }
}

type CachedAnalysisPayload = Pick<AnalyzeResponse, "risk_score" | "signals" | "evidence_quotes" | "scam_type">;

const memCacheGlobal = globalThis as typeof globalThis & {
  __analysisCacheMem?: Map<string, { result: CachedAnalysisPayload; provider: string }>;
};
memCacheGlobal.__analysisCacheMem ??= new Map();

function computeCacheKey(transcript: string): string {
  const normalized = transcript.replace(/\s+/g, " ").trim().toLowerCase();
  return crypto.createHash("sha256").update(`${normalized}:${ANALYZE_PROMPT_VERSION}`).digest("hex");
}

async function getCachedAnalysis(
  key: string
): Promise<{ result: CachedAnalysisPayload; provider: string } | null> {
  if (sb) {
    try {
      const { data, error } = await sb
        .from("analysis_cache")
        .select("result, provider")
        .eq("key", key)
        .maybeSingle();
      if (error) {
        console.warn("[analysis_cache] read warning:", error.message);
        return null;
      }
      if (data && data.result && typeof data.result === "object") {
        return {
          result: data.result as CachedAnalysisPayload,
          provider: typeof data.provider === "string" ? data.provider : "cache",
        };
      }
      return null;
    } catch (err) {
      console.warn("[analysis_cache] read error:", err instanceof Error ? err.message : String(err));
      return null;
    }
  }
  return memCacheGlobal.__analysisCacheMem!.get(key) ?? null;
}

async function setCachedAnalysis(
  key: string,
  result: CachedAnalysisPayload,
  provider: string
): Promise<void> {
  if (sb) {
    try {
      const { error } = await sb
        .from("analysis_cache")
        .upsert({ key, result, provider }, { onConflict: "key" });
      if (error) {
        console.warn("[analysis_cache] write warning:", error.message);
      }
    } catch (err) {
      console.warn("[analysis_cache] write error:", err instanceof Error ? err.message : String(err));
    }
    return;
  }
  memCacheGlobal.__analysisCacheMem!.set(key, { result, provider });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  let body: AnalyzeRequest;

  try {
    await requireAuthenticatedUser();
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  try {
    body = (await req.json()) as AnalyzeRequest;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const textInput = typeof body.text === "string" ? body.text.trim() : "";
  const audioBase64 = typeof body.audio_base64 === "string" ? body.audio_base64.trim() : "";
  const mime = typeof body.mime === "string" ? body.mime.trim() : "";
  const sampleId = typeof body.sample_id === "string" ? body.sample_id.trim() : "";

  if (!textInput && !audioBase64 && !sampleId) {
    return NextResponse.json(
      { error: "Vui lòng cung cấp nội dung văn bản (text), âm thanh (audio_base64) hoặc sample_id." },
      { status: 400 }
    );
  }

  if (textInput && textInput.length > MAX_TRANSCRIPT_CHARS) {
    return NextResponse.json(
      { error: `Nội dung văn bản vượt quá giới hạn ${MAX_TRANSCRIPT_CHARS} ký tự.` },
      { status: 400 }
    );
  }

  let audioBuffer: Buffer | null = null;
  if (audioBase64) {
    const cleanBase64 = audioBase64.includes(",") ? audioBase64.split(",").pop() || "" : audioBase64;
    audioBuffer = Buffer.from(cleanBase64, "base64");
    if (audioBuffer.length === 0) {
      return NextResponse.json({ error: "Dữ liệu âm thanh trống hoặc không hợp lệ." }, { status: 400 });
    }
    if (audioBuffer.length > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Tệp âm thanh vượt quá giới hạn tối đa 10MB." },
        { status: 400 }
      );
    }
  }

  let transcript = textInput;
  if (!transcript && !audioBuffer && sampleId) {
    const scenarioText = await readScenarioTranscript(sampleId);
    if (!scenarioText) {
      return NextResponse.json({ error: `Không tìm thấy kịch bản mẫu "${sampleId}".` }, { status: 404 });
    }
    transcript = scenarioText;
  }

  try {
    if (audioBuffer) {
      transcript = await transcribe(audioBuffer, mime || "audio/mp3");
    }

    if (transcript.length > MAX_TRANSCRIPT_CHARS) {
      transcript = transcript.slice(0, MAX_TRANSCRIPT_CHARS);
    }

    const noCache = Boolean(body.no_cache);
    const noMatch = Boolean(body.no_match);
    const txId = typeof body.transaction_id === "string" ? body.transaction_id.trim() : undefined;
    if (txId) await requireTransactionAccess(txId);
    const cacheKey = computeCacheKey(transcript);
    if (!noCache) {
      const cached = await getCachedAnalysis(cacheKey);
      if (cached) {
        const baseRes: AnalyzeResponse = {
          transcript,
          risk_score: cached.result.risk_score,
          signals: cached.result.signals,
          evidence_quotes: cached.result.evidence_quotes,
          scam_type: cached.result.scam_type,
          provider: cached.provider,
          cached: true,
        };
        const res = await applyCommunityMatch(baseRes, txId, noMatch);
        if (txId) {
          await saveTransactionAnalysis(txId, res).catch(() => {});
        }
        console.info("[/api/analyze]", {
          len: transcript.length,
          ms: Date.now() - startedAt,
          cached: true,
          provider: cached.provider,
          matched: Boolean(res.similar_scenario),
        });
        return NextResponse.json(res);
      }
    }

    const { data: llmResult, provider } = await chatJSONWithMeta<RawLLMAnalyzeResult>(
      ANALYZE_SYSTEM_PROMPT,
      transcript,
      ANALYZE_RESPONSE_SCHEMA
    );

    const signals = {
      urgency: clampSignal(llmResult.signals?.urgency),
      legal_threat: clampSignal(llmResult.signals?.legal_threat),
      isolation: clampSignal(llmResult.signals?.isolation),
      transfer_demand: clampSignal(llmResult.signals?.transfer_demand),
    };
    const rawRiskScore = signals.urgency + signals.legal_threat + signals.isolation + signals.transfer_demand;
    const evidence_quotes = filterEvidenceQuotes(llmResult.evidence_quotes, transcript);
    const scam_type = normalizeScamType(llmResult.scam_type, rawRiskScore);

    // Quy tắc sàn rủi ro: nếu đã nhận diện là kịch bản lừa đảo, có yêu cầu chuyển tiền/OTP rõ ràng (>= 15)
    // kèm ít nhất một tín hiệu thao túng khác (>= 10), điểm rủi ro tối thiểu là 70 để kích hoạt can thiệp.
    const hasOtherSignal = signals.urgency >= 10 || signals.legal_threat >= 10 || signals.isolation >= 10;
    const risk_score =
      scam_type !== "Không lừa đảo" && signals.transfer_demand >= 15 && hasOtherSignal
        ? Math.max(rawRiskScore, 70)
        : rawRiskScore;

    const baseRes: AnalyzeResponse = {
      transcript,
      risk_score,
      signals,
      evidence_quotes,
      scam_type,
      provider,
    };

    await setCachedAnalysis(
      cacheKey,
      { risk_score, signals, evidence_quotes, scam_type },
      provider
    );

    const res = await applyCommunityMatch(baseRes, txId, noMatch);

    if (txId) {
      await saveTransactionAnalysis(txId, res).catch(() => {});
    }

    console.info("[/api/analyze]", {
      len: transcript.length,
      ms: Date.now() - startedAt,
      fallback: false,
      matched: Boolean(res.similar_scenario),
    });

    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof LLMError && err.code === "UNSUPPORTED_AUDIO") {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }

    if (sampleId) {
      const rawFallbackRes = await readFallbackResponse(sampleId);
      if (rawFallbackRes) {
        const txId = typeof body.transaction_id === "string" ? body.transaction_id.trim() : undefined;
        const fallbackRes = await applyCommunityMatch(rawFallbackRes, txId, Boolean(body.no_match));
        if (txId) {
          await saveTransactionAnalysis(txId, fallbackRes).catch(() => {});
        }
        console.info("[/api/analyze]", {
          len: fallbackRes.transcript.length,
          ms: Date.now() - startedAt,
          fallback: true,
          matched: Boolean(fallbackRes.similar_scenario),
        });
        return NextResponse.json(fallbackRes);
      }
    }

    console.error("[/api/analyze] error", {
      code: err instanceof LLMError ? err.code : "UNKNOWN",
      ms: Date.now() - startedAt,
    });

    return NextResponse.json(
      { error: "Hệ thống phân tích AI tạm thời bận hoặc gặp sự cố kết nối. Vui lòng thử lại sau." },
      { status: 502 }
    );
  }
}
