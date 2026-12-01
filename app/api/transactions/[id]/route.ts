import { NextResponse } from "next/server";
import { AppError, getTransaction } from "@/lib/transactions";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã giao dịch (id)." }, { status: 400 });
  }

  try {
    const tx = await getTransaction(id);
    if (!tx) {
      return NextResponse.json({ error: "Không tìm thấy giao dịch." }, { status: 404 });
    }
    return NextResponse.json(tx);
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy thông tin giao dịch.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
