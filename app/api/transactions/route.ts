import { NextResponse } from "next/server";
import { AppError, createTransaction } from "@/lib/transactions";
import type { CreateTransactionRequest } from "@/lib/types";
import { AuthorizationError, requireAuthenticatedUser, resolveLegacyIdentity } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let identity;
  try { const { user } = await requireAuthenticatedUser(); identity = await resolveLegacyIdentity(user.id); if (!identity) throw new AuthorizationError(403, "Wallet is not linked to this account."); }
  catch (err) { if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status }); throw err; }
  let body: Partial<CreateTransactionRequest>;
  try {
    body = (await req.json()) as Partial<CreateTransactionRequest>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
  const recipientAccount = typeof body.recipient_account === "string" ? body.recipient_account.trim() : "";
  const amount = typeof body.amount === "number" ? body.amount : Number.NaN;

  if (!recipientAccount || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Thiếu user_id, recipient_account hoặc amount phải là số dương." },
      { status: 400 }
    );
  }

  if (
    body.hour !== undefined &&
    (typeof body.hour !== "number" || !Number.isFinite(body.hour) || body.hour < 0 || body.hour > 23)
  ) {
    return NextResponse.json({ error: "Tham số hour phải nằm trong khoảng 0 đến 23." }, { status: 400 });
  }

  try {
    const result = await createTransaction({
      user_id: identity.legacy_id,
      auth_user_id: (await requireAuthenticatedUser()).user.id,
      recipient_account: recipientAccount,
      recipient_phone: typeof body.recipient_phone === "string" ? body.recipient_phone : undefined,
      recipient_name: typeof body.recipient_name === "string" ? body.recipient_name : undefined,
      amount,
      note: typeof body.note === "string" ? body.note : undefined,
      hour: body.hour,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message, ...(err.code ? { code: err.code } : {}) },
        { status: err.status }
      );
    }
    const msg = err instanceof Error ? err.message : "Không thể tạo giao dịch.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
