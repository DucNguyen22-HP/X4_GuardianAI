import { NextResponse } from "next/server";
import type { AnalyzeResponse } from "@/lib/types";

// MOCK: A thay bằng Whisper + LLM ngày 30/11. Schema giữ nguyên để B không phải sửa.
export async function POST() {
  const res: AnalyzeResponse = {
    transcript: "Tôi là cán bộ công an. Tài khoản của anh liên quan đường dây rửa tiền, phải chuyển tiền vào tài khoản tạm giữ ngay hôm nay và không được nói với ai.",
    risk_score: 92,
    signals: { urgency: 22, legal_threat: 24, isolation: 21, transfer_demand: 25 },
    evidence_quotes: ["liên quan đường dây rửa tiền", "chuyển tiền vào tài khoản tạm giữ ngay hôm nay", "không được nói với ai"],
    scam_type: "Giả danh công an",
    mock: true,
  };
  return NextResponse.json(res);
}
