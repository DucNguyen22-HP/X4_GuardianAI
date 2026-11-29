import { NextResponse } from "next/server";
import { resetDemo } from "@/lib/store";

export async function POST() {
  try {
    const result = await resetDemo();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Không thể reset dữ liệu demo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
