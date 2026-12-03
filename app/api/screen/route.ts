import { NextResponse } from "next/server";
import type { ScreenRequest } from "@/lib/types";
import { screen } from "@/lib/rules";
import { findBlacklist, getWallet } from "@/lib/store";
import { AuthorizationError, requireAuthenticatedUser, resolveLegacyIdentity } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let identity;
  try {
    const { user } = await requireAuthenticatedUser();
    identity = await resolveLegacyIdentity(user.id);
    if (!identity) throw new AuthorizationError(403, "Wallet is not linked to this account.");
  } catch (err) { if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status }); throw err; }
  let body: ScreenRequest;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON không hợp lệ" }, { status: 400 }); }
  if (!body.recipient_account || typeof body.amount !== "number" || body.amount <= 0) {
    return NextResponse.json({ error: "Thiếu user_id, recipient_account hoặc amount" }, { status: 400 });
  }
  const [wallet, bl] = await Promise.all([getWallet(identity.legacy_id), findBlacklist(body.recipient_account, body.recipient_phone)]);
  const res = screen({ ...body, user_id: identity.legacy_id }, { balance: wallet.balance, knownRecipients: wallet.known, blacklistAccount: bl.acc, blacklistPhone: bl.ph });
  return NextResponse.json(res);
}
