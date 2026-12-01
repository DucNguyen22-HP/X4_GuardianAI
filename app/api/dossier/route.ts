// STUB (GET): Endpoint giả lấy hồ sơ chứng cứ theo transaction_id; POST giữ nguyên hành vi hiện có.
import { NextResponse } from "next/server";
import type { DossierRequest, DossierResponse } from "@/lib/types";
import { addBlacklist } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const transactionId = (url.searchParams.get("transaction_id") || "").trim();

  if (!transactionId) {
    return NextResponse.json({ error: "Thiếu tham số transaction_id." }, { status: 400 });
  }

  const res: DossierResponse = {
    id: "dos-stub-001",
    transaction_id: transactionId,
    risk_score: 92,
    summary: "Hồ sơ chứng cứ lừa đảo giả danh công an — đã đưa STK vào blacklist cộng đồng.",
    entities: {
      account: "1234567890",
      phone: "0901234567",
      name: "NGUYEN VAN X",
      amount: 18_000_000,
    },
    scam_type: "Giả danh công an",
    evidence: ["liên quan đường dây rửa tiền", "không được nói với ai"],
    blacklisted: true,
    created_at: new Date().toISOString(),
    mock: true,
  };

  return NextResponse.json(res);
}

// MOCK: trả hồ sơ cứng NHƯNG đã đẩy STK vào blacklist thật -> màn "miễn dịch" của B chạy được từ hôm nay.
// Tạm thời lấy STK từ body.account để B test (A sẽ đọc từ bảng transactions ngày 1/12).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as DossierRequest & { account?: string; amount?: number };
  const account = body.account ?? "9704000099990000";
  await addBlacklist({ account, source: "community", scam_type: "Giả danh công an" });
  const res: DossierResponse = {
    entities: { account, name: "NGUYEN VAN X", amount: body.amount ?? 15_000_000 },
    scam_type: "Giả danh công an",
    evidence: ["liên quan đường dây rửa tiền", "không được nói với ai"],
    blacklisted: true,
    created_at: new Date().toISOString(),
    mock: true,
  };
  return NextResponse.json(res);
}
