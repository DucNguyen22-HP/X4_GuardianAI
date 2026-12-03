import { NextResponse } from "next/server";
import { AppError, getWalletView } from "@/lib/transactions";
import { AuthorizationError, requireAuthenticatedUser, resolveLegacyIdentity } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user } = await requireAuthenticatedUser();
    const identity = await resolveLegacyIdentity(user.id);
    if (!identity) return NextResponse.json({ error: "Wallet is not linked to this account." }, { status: 404 });
    const userId = identity.legacy_id;
    const wallet = await getWalletView(userId);
    if (!wallet) {
      return NextResponse.json({ error: "Không tìm thấy ví người dùng." }, { status: 404 });
    }
    return NextResponse.json(wallet);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy thông tin ví.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
