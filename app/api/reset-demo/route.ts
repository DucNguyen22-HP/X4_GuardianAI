import { NextResponse } from "next/server";
import { resetDemo } from "@/lib/store";

export async function POST(req: Request) {
  const secret = process.env.RESET_SECRET_KEY;
  if (secret && req.headers.get("x-reset-key") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await resetDemo();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Không thể reset dữ liệu demo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
