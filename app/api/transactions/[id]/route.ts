// STUB: Endpoint giả lấy chi tiết một giao dịch theo id để frontend nối UI và polling.
import { NextResponse } from "next/server";
import type { Transaction } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã giao dịch (id)." }, { status: 400 });
  }

  if (id === "not-found") {
    return NextResponse.json({ error: "Không tìm thấy giao dịch." }, { status: 404 });
  }

  const now = new Date().toISOString();
  const tx: Transaction = {
    id,
    user_id: "user_a",
    recipient_account: "1234567890",
    recipient_phone: "0901234567",
    recipient_name: "NGUYEN VAN X",
    amount: 18_000_000,
    note: "Chuyển tiền xác minh tài khoản",
    status: "pending",
    verdict: "review",
    reasons: [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại",
    ],
    risk_score: 88,
    scam_type: "Giả danh công an",
    transcript: "Tôi là cán bộ điều tra, tài khoản của bác liên quan đường dây rửa tiền, cần chuyển tiền ngay và không được nói với ai.",
    evidence_quotes: ["liên quan đường dây rửa tiền", "không được nói với ai"],
    qa_history: [
      { q: "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?", a: "Có, họ dặn tuyệt đối không nói cho con cái biết." },
    ],
    final_risk: 92,
    guardian_id: "guardian_a",
    created_at: now,
    updated_at: now,
  };

  return NextResponse.json(tx);
}
