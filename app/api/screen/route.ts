import { NextResponse } from "next/server";
import type { ScreenRequest } from "@/lib/types";
import { screen } from "@/lib/rules";
import { findBlacklist, getWallet } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: ScreenRequest;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON không hợp lệ" }, { status: 400 }); }
  if (!body.user_id || !body.recipient_account || typeof body.amount !== "number" || body.amount <= 0) {
    return NextResponse.json({ error: "Thiếu user_id, recipient_account hoặc amount" }, { status: 400 });
  }
  const [wallet, bl] = await Promise.all([getWallet(body.user_id), findBlacklist(body.recipient_account, body.recipient_phone)]);
  const res = screen(body, { balance: wallet.balance, knownRecipients: wallet.known, blacklistAccount: bl.acc, blacklistPhone: bl.ph });
  return NextResponse.json(res);
}
