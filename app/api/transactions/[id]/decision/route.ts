import { NextResponse } from "next/server";
import { AppError, decideTransaction } from "@/lib/transactions";
import type { GuardianDecisionRequest } from "@/lib/types";
import { AuthorizationError, requireAuthenticatedUser, resolveLegacyIdentity } from "@/lib/auth";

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
    const { user, db } = await requireAuthenticatedUser();
    const identity = await resolveLegacyIdentity(user.id);
    if (!identity) throw new AuthorizationError(403, "Guardian identity is not linked.");
    const { data: tx, error: txError } = await db.from("transactions").select("auth_user_id").eq("id", id).maybeSingle();
    if (txError) throw new AuthorizationError(500, "Unable to check transaction authorization.");
    if (!tx) throw new AuthorizationError(404, "Transaction not found.");
    const { data: link, error: linkError } = await db.from("guardian_links").select("can_block, can_allow").eq("protected_auth_user_id", tx.auth_user_id).eq("guardian_auth_user_id", user.id).eq("status", "active").maybeSingle();
    if (linkError) throw new AuthorizationError(500, "Unable to check Guardian permission.");
    if (!link || (decision === "block" && link.can_block === false) || (decision === "allow" && link.can_allow === false)) throw new AuthorizationError(403, "Guardian permission is not granted.");
    const result = await decideTransaction(id, identity.legacy_id, decision, user.id);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể xử lý quyết định giám hộ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
