import { NextResponse } from "next/server";
import { listDossiers } from "@/lib/dossier";
import { AppError } from "@/lib/transactions";
import { AuthorizationError, requireAuthenticatedUser, resolveLegacyIdentity } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limitParam = url.searchParams.get("limit");
  let limit = 20;
  if (limitParam !== null && limitParam.trim() !== "") {
    const trimmedLimit = limitParam.trim();
    if (!/^\d+$/.test(trimmedLimit)) {
      return NextResponse.json(
        { error: "Tham số limit không hợp lệ. Phải là số nguyên dương (1–50)." },
        { status: 400 }
      );
    }
    const parsedLimit = Number(trimmedLimit);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1) {
      return NextResponse.json(
        { error: "Tham số limit không hợp lệ. Giá trị tối thiểu là 1." },
        { status: 400 }
      );
    }
    limit = Math.min(parsedLimit, 50);
  }

  const cursorParam = (url.searchParams.get("cursor") || "").trim() || undefined;

  try {
    const { user } = await requireAuthenticatedUser();
    const identity = await resolveLegacyIdentity(user.id);
    if (!identity) throw new AuthorizationError(403, "Account has no linked legacy identity.");
    const guardianId = identity.identity_kind === "guardian" ? identity.legacy_id : undefined;
    const userId = identity.identity_kind === "user" ? identity.legacy_id : undefined;
    const { db } = await requireAuthenticatedUser();
    const linkResult = guardianId
      ? await db
          .from("guardian_links")
          .select("protected_auth_user_id")
          .eq("guardian_auth_user_id", user.id)
          .eq("status", "active")
          .eq("can_view_dossiers", true)
      : null;
    if (linkResult?.error) throw new AuthorizationError(500, "Unable to resolve Guardian relationships.");
    const result = await listDossiers({
      authUserId: user.id,
      protectedAuthUserIds: linkResult?.data?.map((link) => link.protected_auth_user_id).filter(Boolean),
      guardianId,
      userId,
      limit,
      cursor: cursorParam,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET /api/dossiers] Lỗi không mong đợi:", err);
    return NextResponse.json(
      { error: "Không thể truy vấn danh sách hồ sơ từ cơ sở dữ liệu." },
      { status: 502 }
    );
  }
}
