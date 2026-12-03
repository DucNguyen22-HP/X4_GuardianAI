import { NextResponse } from "next/server";
import { chatJSON } from "@/lib/llm";
import { AppError, getTransaction, saveTransactionVerify } from "@/lib/transactions";
import type { Transaction, VerifyRequest, VerifyResponse } from "@/lib/types";
import { VERIFY_RESPONSE_SCHEMA, VERIFY_SYSTEM_PROMPT } from "@/prompts/verify";
import { AuthorizationError, requireTransactionAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_ROUNDS = 3;
const MAX_ANSWER_CHARS = 500;
const VERIFY_LLM_TIMEOUT_MS = 12_000;

const FALLBACK_QUESTIONS = [
  "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?",
  "Cơ quan công an thật có yêu cầu chuyển tiền vào tài khoản cá nhân không? Bạn đã tự gọi lại số chính thức để kiểm tra chưa?",
  "Bạn có đang bị thúc ép phải chuyển ngay trong hôm nay không?",
];

interface RawLLMVerifyResult {
  done?: unknown;
  next_question?: unknown;
  final_risk?: unknown;
}

function clampRisk(val: unknown, defaultVal = 60): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return defaultVal;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function buildVerifyUserPrompt(
  tx: Transaction,
  qaHistory: { q: string; a: string | null }[],
  forceDone: boolean
): string {
  const baseRisk = typeof tx.risk_score === "number" ? tx.risk_score : 60;
  const payload = {
    transcript: tx.transcript || "(Chưa có transcript)",
    scam_type: tx.scam_type || "(Chưa xác định)",
    evidence_quotes: tx.evidence_quotes ?? [],
    risk_score: baseRisk,
    reasons: tx.reasons ?? [],
    qa_history: qaHistory,
    round_completed: qaHistory.filter((item) => item.a !== null).length,
    max_rounds: MAX_ROUNDS,
    instruction: forceDone
      ? "Đã đủ 3 vòng hỏi tối đa. BẮT BUỘC đặt done = true, next_question = \"\" và chấm final_risk (0-100)."
      : qaHistory.length === 0
        ? "Chưa có câu hỏi nào. Hãy đặt câu hỏi phản biện đầu tiên (done = false)."
        : "Dựa vào lịch sử hỏi đáp trên, hãy đặt câu hỏi phản biện tiếp theo (không lặp lại) hoặc kết thúc nếu đã đủ rõ.",
  };
  return JSON.stringify(payload, null, 2);
}

async function callVerifyLLMWithTimeout(
  tx: Transaction,
  qaHistory: { q: string; a: string | null }[],
  forceDone: boolean
): Promise<RawLLMVerifyResult> {
  const userPrompt = buildVerifyUserPrompt(tx, qaHistory, forceDone);
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      chatJSON<RawLLMVerifyResult>(VERIFY_SYSTEM_PROMPT, userPrompt, VERIFY_RESPONSE_SCHEMA, {
        retries: 1,
        timeoutMs: VERIFY_LLM_TIMEOUT_MS,
        noRateLimitWait: true,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("VERIFY_LLM_TIMEOUT")), VERIFY_LLM_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  let body: VerifyRequest;

  try {
    body = (await req.json()) as VerifyRequest;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const transactionId = typeof body?.transaction_id === "string" ? body.transaction_id.trim() : "";
  if (!transactionId) {
    return NextResponse.json({ error: "Thiếu mã giao dịch (transaction_id)." }, { status: 400 });
  }

  try {
    await requireTransactionAccess(transactionId);
    const tx = await getTransaction(transactionId);
    if (!tx) {
      return NextResponse.json({ error: "Không tìm thấy giao dịch." }, { status: 404 });
    }

    if (tx.status !== "pending") {
      return NextResponse.json(
        { error: "Giao dịch đã được quyết định, không thể hỏi phản biện thêm." },
        { status: 409 }
      );
    }

    // Dùng qa_history trong DB; giữ trường history trong VerifyRequest chỉ để tương thích contract
    const qaHistory = tx.qa_history.map((item) => ({ q: item.q, a: item.a }));
    const answeredCountExisting = qaHistory.filter((item) => item.a !== null).length;

    // Đã hoàn tất trước đó -> trả lại kết quả đã lưu
    if (typeof tx.final_risk === "number") {
      const res: VerifyResponse = {
        done: true,
        final_risk: clampRisk(tx.final_risk, 60),
        round: answeredCountExisting,
        max_rounds: MAX_ROUNDS,
      };
      return NextResponse.json(res);
    }

    const rawAnswer = typeof body.answer === "string" ? body.answer.trim() : "";
    const answer = rawAnswer.length > 0 ? rawAnswer.slice(0, MAX_ANSWER_CHARS) : "";

    // Không có answer: chống bấm hai lần nếu đang có câu hỏi chưa trả lời
    if (!answer) {
      const pendingQuestion = [...qaHistory].reverse().find((item) => item.a === null);
      if (pendingQuestion) {
        const res: VerifyResponse = {
          done: false,
          next_question: pendingQuestion.q,
          round: qaHistory.length,
          max_rounds: MAX_ROUNDS,
        };
        return NextResponse.json(res);
      }
    } else {
      // Có answer: điền vào câu hỏi gần nhất chưa có đáp án (a: null)
      let targetIdx = -1;
      for (let i = qaHistory.length - 1; i >= 0; i--) {
        if (qaHistory[i].a === null) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx !== -1) {
        qaHistory[targetIdx] = { q: qaHistory[targetIdx].q, a: answer };
      }
    }

    const answeredCount = qaHistory.filter((item) => item.a !== null).length;
    const forceDone = answeredCount >= MAX_ROUNDS;
    const baseRisk = typeof tx.risk_score === "number" ? clampRisk(tx.risk_score, 60) : 60;

    let usedFallback = false;
    let done = forceDone;
    let nextQuestion = "";
    let finalRisk = baseRisk;

    try {
      const llmRes = await callVerifyLLMWithTimeout(tx, qaHistory, forceDone);

      if (forceDone) {
        done = true;
        finalRisk = clampRisk(llmRes.final_risk, baseRisk);
      } else {
        const llmDone = Boolean(llmRes.done);
        const llmQuestion = typeof llmRes.next_question === "string" ? llmRes.next_question.trim() : "";

        // Nếu đã có ít nhất 1 câu trả lời và LLM quyết định kết thúc
        if (llmDone && answeredCount > 0) {
          done = true;
          finalRisk = clampRisk(llmRes.final_risk, baseRisk);
        } else if (llmQuestion) {
          done = false;
          nextQuestion = llmQuestion;
        } else {
          // LLM trả về câu hỏi rỗng khi chưa được phép kết thúc -> fallback
          usedFallback = true;
          done = false;
          nextQuestion = FALLBACK_QUESTIONS[Math.min(answeredCount, FALLBACK_QUESTIONS.length - 1)];
        }
      }
    } catch (err) {
      usedFallback = true;
      console.warn("[/api/verify] LLM fallback:", {
        reason: err instanceof Error ? err.message : "UNKNOWN",
        ms: Date.now() - startedAt,
      });

      if (forceDone) {
        done = true;
        finalRisk = baseRisk;
      } else {
        done = false;
        nextQuestion = FALLBACK_QUESTIONS[Math.min(answeredCount, FALLBACK_QUESTIONS.length - 1)];
      }
    }

    if (done) {
      await saveTransactionVerify(tx.id, qaHistory, finalRisk);
      const res: VerifyResponse = {
        done: true,
        final_risk: finalRisk,
        round: answeredCount,
        max_rounds: MAX_ROUNDS,
        ...(usedFallback ? { fallback: true } : {}),
      };
      return NextResponse.json(res);
    }

    qaHistory.push({ q: nextQuestion, a: null });
    await saveTransactionVerify(tx.id, qaHistory);

    const res: VerifyResponse = {
      done: false,
      next_question: nextQuestion,
      round: qaHistory.length,
      max_rounds: MAX_ROUNDS,
      ...(usedFallback ? { fallback: true } : {}),
    };
    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message, ...(err.code ? { code: err.code } : {}) }, { status: err.status });
    }
    console.error("[/api/verify] error:", err);
    return NextResponse.json({ error: "Lỗi máy chủ khi xử lý xác minh phản biện." }, { status: 500 });
  }
}
