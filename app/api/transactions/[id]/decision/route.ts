// STUB: Endpoint giả ghi nhận quyết định của Giám hộ (chặn hoặc cho phép giao dịch).
import { NextResponse } from "next/server";
import type {
  DossierResponse,
  GuardianDecisionRequest,
  GuardianDecisionResponse,
  Transaction,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã giao dịch (id)." }, { status: 400 });
  }

  let body: Partial<GuardianDecisionRequest>;
  try {
    body = (await req.json()) as Partial<GuardianDecisionRequest>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const guardianId = typeof body.guardian_id === "string" ? body.guardian_id.trim() : "";
  const decision = body.decision;

  if (!guardianId) {
    return NextResponse.json({ error: "Thiếu guardian_id." }, { status: 400 });
  }

  if (decision !== "block" && decision !== "allow") {
    return NextResponse.json(
      { error: "Giá trị decision không hợp lệ. Chỉ chấp nhận 'block' hoặc 'allow'." },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const isBlock = decision === "block";

  const transaction: Transaction = {
    id,
    user_id: "user_a",
    recipient_account: "1234567890",
    recipient_phone: "0901234567",
    recipient_name: "NGUYEN VAN X",
    amount: 18_000_000,
    note: "Chuyển tiền xác minh tài khoản",
    status: isBlock ? "blocked" : "completed",
    verdict: "review",
    reasons: [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại",
    ],
    risk_score: 88,
    scam_type: "Giả danh công an",
    evidence_quotes: ["liên quan đường dây rửa tiền", "không được nói với ai"],
    qa_history: [
      { q: "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?", a: "Có" },
    ],
    final_risk: 92,
    guardian_id: guardianId,
    guardian_decision: decision,
    guardian_decided_at: now,
    created_at: now,
    updated_at: now,
  };

  const dossier: DossierResponse | undefined = isBlock
    ? {
        id: "dos-stub-001",
        transaction_id: id,
        risk_score: 92,
        summary: "Giám hộ đã chặn giao dịch nghi ngờ giả danh công an và đưa STK vào blacklist cộng đồng.",
        entities: {
          account: transaction.recipient_account,
          phone: transaction.recipient_phone,
          name: transaction.recipient_name,
          amount: transaction.amount,
        },
        scam_type: "Giả danh công an",
        evidence: ["liên quan đường dây rửa tiền", "không được nói với ai"],
        blacklisted: true,
        created_at: now,
        mock: true,
      }
    : undefined;

  const res: GuardianDecisionResponse = {
    transaction,
    ...(dossier ? { dossier } : {}),
    mock: true,
  };

  return NextResponse.json(res);
}
