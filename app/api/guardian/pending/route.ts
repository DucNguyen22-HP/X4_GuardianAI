import { NextResponse } from "next/server";
import { AppError, getGuardianPending } from "@/lib/transactions";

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

  try {
    const res = await getGuardianPending(guardianId, statusParam);
    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy danh sách giao dịch giám hộ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
