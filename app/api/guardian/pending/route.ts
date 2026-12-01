// STUB: Endpoint giả trả danh sách giao dịch cho màn hình Giám hộ (polling 2-3 giây).
import { NextResponse } from "next/server";
import type { GuardianPendingResponse, Transaction } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const guardianId = (url.searchParams.get("guardian_id") || "").trim();
  const statusParam = (url.searchParams.get("status") || "pending").trim();

  if (!guardianId) {
    return NextResponse.json({ error: "Thiếu tham số guardian_id." }, { status: 400 });
  }

  if (statusParam !== "pending" && statusParam !== "all") {
    return NextResponse.json(
      { error: "Tham số status không hợp lệ. Chỉ chấp nhận 'pending' hoặc 'all'." },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const pendingTx: Transaction = {
    id: "tx-stub-001",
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
    transcript: "Tôi là cán bộ điều tra, tài khoản của bác liên quan đường dây rửa tiền, không được nói với ai.",
    evidence_quotes: ["liên quan đường dây rửa tiền", "không được nói với ai"],
    qa_history: [
      { q: "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?", a: "Có" },
    ],
    final_risk: 92,
    guardian_id: guardianId,
    created_at: now,
    updated_at: now,
  };

  const completedTx: Transaction = {
    id: "tx-stub-000",
    user_id: "user_a",
    recipient_account: "0011223344",
    recipient_name: "TRAN THI HOA",
    amount: 500_000,
    note: "Tiền chợ tuần",
    status: "completed",
    verdict: "allow",
    reasons: [],
    qa_history: [],
    guardian_id: guardianId,
    guardian_decision: "allow",
    guardian_decided_at: now,
    created_at: now,
    updated_at: now,
  };

  const items = statusParam === "all" ? [pendingTx, completedTx] : [pendingTx];

  const res: GuardianPendingResponse = {
    items,
    mock: true,
  };

  return NextResponse.json(res);
}
