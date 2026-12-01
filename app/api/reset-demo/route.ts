import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { resetDemo } from "@/lib/store";

export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: Request) {
  const expected = (process.env.RESET_KEY || process.env.RESET_SECRET_KEY || "").trim();
  const provided = (req.headers.get("x-reset-key") || "").trim();

  if (!expected || !provided || !safeEqual(provided, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const result = await resetDemo();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Không thể reset dữ liệu demo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
