import { NextResponse } from "next/server";
import { AppError, decideTransaction } from "@/lib/transactions";
import type { GuardianDecisionRequest } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã giao dịch (id)." }, { status: 400 });
  }

  let body: Partial<GuardianDecisionRequest>;
  try {
    body = (await req.json()) as Partial<GuardianDecisionRequest>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const guardianId = typeof body.guardian_id === "string" ? body.guardian_id.trim() : "";
  const decision = body.decision;

  if (!guardianId) {
    return NextResponse.json({ error: "Thiếu guardian_id." }, { status: 400 });
  }

  if (decision !== "block" && decision !== "allow") {
    return NextResponse.json(
      { error: "Giá trị decision không hợp lệ. Chỉ chấp nhận 'block' hoặc 'allow'." },
      { status: 400 }
    );
  }

  try {
    const result = await decideTransaction(id, guardianId, decision);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể xử lý quyết định giám hộ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
