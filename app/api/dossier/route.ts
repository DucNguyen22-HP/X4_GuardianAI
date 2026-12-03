import { NextResponse } from "next/server";
import { createDossierForTransaction, getDossierByTransactionId } from "@/lib/dossier";
import { AppError, getTransaction } from "@/lib/transactions";
import type { DossierRequest } from "@/lib/types";
import { AuthorizationError, requireDossierAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const transactionId = (url.searchParams.get("transaction_id") || "").trim();

  if (!transactionId) {
    return NextResponse.json({ error: "Thiếu tham số transaction_id." }, { status: 400 });
  }

  try {
    await requireDossierAccess(transactionId);
    const dossier = await getDossierByTransactionId(transactionId);
    if (!dossier) {
      return NextResponse.json({ error: "Không tìm thấy hồ sơ cho giao dịch này." }, { status: 404 });
    }
    return NextResponse.json(dossier);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể lấy hồ sơ chứng cứ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  let body: Partial<DossierRequest> & Record<string, unknown>;
  try {
    body = (await req.json()) as Partial<DossierRequest> & Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không phải JSON hợp lệ." }, { status: 400 });
  }

  const transactionId = typeof body.transaction_id === "string" ? body.transaction_id.trim() : "";
  if (!transactionId) {
    return NextResponse.json(
      { error: "Thiếu transaction_id hợp lệ. Chỉ chấp nhận định dạng { transaction_id }." },
      { status: 400 }
    );
  }

  try {
    await requireDossierAccess(transactionId);
    const tx = await getTransaction(transactionId);
    if (!tx) {
      return NextResponse.json({ error: "Không tìm thấy giao dịch." }, { status: 404 });
    }
    if (tx.status !== "blocked") {
      return NextResponse.json({ error: "Chỉ tạo hồ sơ cho giao dịch đã bị chặn" }, { status: 409 });
    }

    const dossier = await createDossierForTransaction(tx);
    return NextResponse.json(dossier);
  } catch (err) {
    if (err instanceof AuthorizationError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Không thể tạo hồ sơ chứng cứ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
