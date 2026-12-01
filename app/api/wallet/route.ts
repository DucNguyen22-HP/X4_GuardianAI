// STUB: Endpoint giả lấy thông tin ví giả lập và lịch sử giao dịch gần đây.
import { NextResponse } from "next/server";
import type { Transaction, WalletResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const SEED_WALLETS: Record<string, { display_name: string; balance: number }> = {
  user_a: { display_name: "Bác Lan (người dùng cần bảo vệ)", balance: 20_000_000 },
  user_b: { display_name: "Anh Minh (nạn nhân thứ hai)", balance: 15_000_000 },
  guardian_a: { display_name: "Chị Hoa (người giám hộ của Bác Lan)", balance: 50_000_000 },
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = (url.searchParams.get("user_id") || "").trim();

  if (!userId) {
    return NextResponse.json({ error: "Thiếu tham số user_id." }, { status: 400 });
  }

  const profile = SEED_WALLETS[userId] ?? {
    display_name: `Người dùng ${userId}`,
    balance: 10_000_000,
  };

  const now = new Date().toISOString();
  const recent: Transaction[] = [
    {
      id: "tx-stub-000",
      user_id: userId,
      recipient_account: "0011223344",
      recipient_name: "TRAN THI HOA",
      amount: 500_000,
      note: "Tiền chợ tuần",
      status: "completed",
      verdict: "allow",
      reasons: [],
      qa_history: [],
      created_at: now,
      updated_at: now,
    },
  ];

  const res: WalletResponse = {
    user_id: userId,
    display_name: profile.display_name,
    balance: profile.balance,
    recent,
    mock: true,
  };

  return NextResponse.json(res);
}
