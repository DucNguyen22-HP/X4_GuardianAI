import { NextResponse } from "next/server";
import { AppError, mapDbTransaction } from "@/lib/transactions";
import { AuthorizationError, requireAuthenticatedGuardianLinks } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const statusParam = new URL(req.url).searchParams.get("status") || "pending";

  if (statusParam !== "pending" && statusParam !== "all") {
    return NextResponse.json(
      { error: "Tham số status không hợp lệ. Chỉ chấp nhận 'pending' hoặc 'all'." },
      { status: 400 }
    );
  }

  try {
    const { db, links } = await requireAuthenticatedGuardianLinks();
    const protectedIds = (links ?? []).map((link) => link.protected_auth_user_id).filter(Boolean);
    let query = db.from("transactions").select("*").in("auth_user_id", protectedIds);
    if (statusParam === "pending") query = query.eq("status", "pending");
    const { data: rows, error } = await query;
    if (error) throw new AuthorizationError(500, "Unable to load Guardian relationships.");
    const unique = new Map<string, unknown>();
    for (const row of rows ?? []) unique.set(String((row as { id?: string }).id), row);
    return NextResponse.json({ items: [...unique.values()].map((row) => mapDbTransaction(row as never)) });
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy danh sách giao dịch giám hộ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
