// STUB: Endpoint giả tạo giao dịch để frontend nối UI trước; khối sau sẽ chạy logic screen & lưu DB thật.
import { NextResponse } from "next/server";
import type {
  CreateTransactionRequest,
  CreateTransactionResponse,
  ScreenResponse,
  Transaction,
} from "@/lib/types";

export async function POST(req: Request) {
  let body: Partial<CreateTransactionRequest>;
  try {
    body = (await req.json()) as Partial<CreateTransactionRequest>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
  const recipientAccount = typeof body.recipient_account === "string" ? body.recipient_account.trim() : "";
  const amount = typeof body.amount === "number" ? body.amount : Number.NaN;

  if (!userId || !recipientAccount || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Thiếu user_id, recipient_account hoặc amount phải là số dương." },
      { status: 400 }
    );
  }

  if (body.hour !== undefined && (typeof body.hour !== "number" || !Number.isFinite(body.hour) || body.hour < 0 || body.hour > 23)) {
    return NextResponse.json({ error: "Tham số hour phải nằm trong khoảng 0 đến 23." }, { status: 400 });
  }

  const now = new Date().toISOString();
  const screen: ScreenResponse = {
    verdict: "review",
    reasons: [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại",
    ],
    rule_hits: ["NEW_RECIPIENT", "HIGH_RATIO"],
    balance: 20_000_000,
    ratio: Math.min(1, Number((amount / 20_000_000).toFixed(2))),
  };

  const transaction: Transaction = {
    id: "tx-stub-001",
    user_id: userId,
    recipient_account: recipientAccount,
    ...(typeof body.recipient_phone === "string" && body.recipient_phone.trim()
      ? { recipient_phone: body.recipient_phone.trim() }
      : {}),
    ...(typeof body.recipient_name === "string" && body.recipient_name.trim()
      ? { recipient_name: body.recipient_name.trim() }
      : { recipient_name: "NGUYEN VAN X" }),
    amount,
    ...(typeof body.note === "string" && body.note.trim() ? { note: body.note.trim() } : {}),
    status: "pending",
    verdict: screen.verdict,
    reasons: screen.reasons,
    qa_history: [],
    guardian_id: "guardian_a",
    created_at: now,
    updated_at: now,
  };

  const res: CreateTransactionResponse = {
    transaction,
    screen,
    mock: true,
  };

  return NextResponse.json(res, { status: 201 });
}
