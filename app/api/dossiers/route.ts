import { NextResponse } from "next/server";
import { listDossiers } from "@/lib/dossier";
import { AppError } from "@/lib/transactions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const guardianId = (url.searchParams.get("guardian_id") || "").trim();
  const userId = (url.searchParams.get("user_id") || "").trim();

  if (!guardianId && !userId) {
    return NextResponse.json(
      { error: "Thiếu tham số bắt buộc: cần truyền guardian_id hoặc user_id." },
      { status: 400 }
    );
  }

  if (guardianId && userId) {
    return NextResponse.json(
      { error: "Chỉ được truyền một trong hai tham số guardian_id hoặc user_id." },
      { status: 400 }
    );
  }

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
    const result = await listDossiers({
      guardianId: guardianId || undefined,
      userId: userId || undefined,
      limit,
      cursor: cursorParam,
    });
    return NextResponse.json(result);
  } catch (err) {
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
