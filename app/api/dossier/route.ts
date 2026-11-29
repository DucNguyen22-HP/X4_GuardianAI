import { NextResponse } from "next/server";
import type { DossierRequest, DossierResponse } from "@/lib/types";
import { addBlacklist } from "@/lib/store";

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
