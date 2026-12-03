import { NextResponse } from "next/server";
import { AuthorizationError, requireAuthenticatedUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: { id: string } }) { try { const { user, db } = await requireAuthenticatedUser(); const { data, error } = await db.from("guardian_links").update({ status: "rejected", rejected_at: new Date().toISOString() }).eq("id", params.id).eq("guardian_auth_user_id", user.id).eq("status", "pending").select("id").maybeSingle(); if (error) throw new AuthorizationError(500, "Unable to reject invitation."); if (!data) return NextResponse.json({ error: "Invitation not found or not available." }, { status: 404 }); return NextResponse.json({ ok: true }); } catch (e) { if (e instanceof AuthorizationError) return NextResponse.json({ error: e.message }, { status: e.status }); return NextResponse.json({ error: "Unable to reject invitation." }, { status: 500 }); } }