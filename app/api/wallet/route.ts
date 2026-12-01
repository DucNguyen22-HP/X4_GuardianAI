import { NextResponse } from "next/server";
import { AppError, getWalletView } from "@/lib/transactions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = (url.searchParams.get("user_id") || "").trim();

  if (!userId) {
    return NextResponse.json({ error: "Thiếu tham số user_id." }, { status: 400 });
  }

  try {
    const wallet = await getWalletView(userId);
    if (!wallet) {
      return NextResponse.json({ error: "Không tìm thấy ví người dùng." }, { status: 404 });
    }
    return NextResponse.json(wallet);
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy thông tin ví.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
