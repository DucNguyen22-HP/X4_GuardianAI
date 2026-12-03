import { NextResponse } from "next/server";
import { AuthorizationError, requireAuthenticatedUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) { try { const { user, db } = await requireAuthenticatedUser(); const { data, error } = await db.from("guardian_links").update({ status: "revoked", revoked_at: new Date().toISOString() }).eq("id", params.id).eq("protected_auth_user_id", user.id).eq("status", "active").select("id").maybeSingle(); if (error) throw new AuthorizationError(500, "Unable to revoke relationship."); if (!data) return NextResponse.json({ error: "Relationship not found or not available." }, { status: 404 }); return NextResponse.json({ ok: true }); } catch (e) { if (e instanceof AuthorizationError) return NextResponse.json({ error: e.message }, { status: e.status }); return NextResponse.json({ error: "Unable to revoke relationship." }, { status: 500 }); } }