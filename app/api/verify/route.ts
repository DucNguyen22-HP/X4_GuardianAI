import { NextResponse } from "next/server";
import type { VerifyRequest, VerifyResponse } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const QUESTIONS = [
  "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?",
  "Cơ quan công an thật có yêu cầu chuyển tiền vào tài khoản cá nhân không? Bạn đã tự gọi lại số chính thức để kiểm tra chưa?",
  "Bạn có đang bị thúc ép phải chuyển ngay trong hôm nay không?",
];

// MOCK: hỏi lần lượt 3 câu rồi kết luận. A thay bằng LLM ngày 1/12.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as VerifyRequest;
  const n = body.history?.length ?? 0;
  const res: VerifyResponse = n >= QUESTIONS.length
    ? { done: true, final_risk: 95, mock: true }
    : { done: false, next_question: QUESTIONS[n], mock: true };
  return NextResponse.json(res);
}
