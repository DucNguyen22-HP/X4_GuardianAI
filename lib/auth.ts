import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sb } from "@/lib/store";
import { canReadAsGuardian, canReadOwnedResource } from "@/lib/authz-policy";

export class AuthorizationError extends Error {
  constructor(public status: 401 | 403 | 404 | 500 | 503, message: string) { super(message); }
}

export async function requireAuthenticatedUser() {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new AuthorizationError(401, "Authentication required.");
  if (!sb) throw new AuthorizationError(503, "Database is not configured.");
  return { supabase, user: data.user, db: sb } as const;
}

export const requireUser = async () => {
  try { return await requireAuthenticatedUser(); } catch (error) {
    if (error instanceof AuthorizationError && error.status === 401) return { user: null } as const;
    throw error;
  }
};

export async function resolveLegacyIdentity(authUserId: string) {
  const { data, error } = await sb!.from("legacy_identity_map").select("legacy_id, identity_kind, auth_user_id").eq("auth_user_id", authUserId).maybeSingle();
  if (error) throw new AuthorizationError(500, "Unable to resolve account identity.");
  return data;
}

export async function getAccountSummaries(ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map<string, { email?: string; display_name?: string }>();
  const { data: profiles, error } = await sb!.from("profiles").select("id, display_name").in("id", unique);
  if (error) throw new AuthorizationError(500, "Unable to load account profiles.");
  const result = new Map<string, { email?: string; display_name?: string }>();
  for (const id of unique) {
    const { data, error: userError } = await sb!.auth.admin.getUserById(id);
    if (userError) throw new AuthorizationError(500, "Unable to load account details.");
    const profile = (profiles ?? []).find((row) => row.id === id);
    result.set(id, { email: data.user?.email, ...(profile?.display_name ? { display_name: profile.display_name } : {}) });
  }
  return result;
}

export async function findAuthUserByEmail(email: string) {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await sb!.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new AuthorizationError(500, "Unable to find invited account.");
    const match = data.users.find((candidate) => candidate.email?.trim().toLowerCase() === wanted);
    if (match) return { id: match.id };
    if (data.users.length < 100) return null;
  }
  throw new AuthorizationError(503, "Account lookup limit reached. Try again later.");
}

export async function requireTransactionAccess(transactionId: string) {
  const { user, db } = await requireAuthenticatedUser();
  const { data: tx, error } = await db.from("transactions").select("id, user_id, auth_user_id").eq("id", transactionId).maybeSingle();
  if (error) throw new AuthorizationError(500, "Unable to check transaction access.");
  if (!tx) throw new AuthorizationError(404, "Transaction not found.");
  if (canReadOwnedResource(user.id, tx.auth_user_id)) return { user, transaction: tx, db } as const;
  const { data: link, error: linkError } = await db.from("guardian_links").select("protected_auth_user_id, guardian_auth_user_id, status, can_view_transactions").eq("protected_auth_user_id", tx.auth_user_id).eq("guardian_auth_user_id", user.id).eq("status", "active").eq("can_view_transactions", true).maybeSingle();
  if (linkError) throw new AuthorizationError(500, "Unable to check Guardian access.");
  if (!canReadAsGuardian(user.id, tx.auth_user_id, link ? [link] : [])) throw new AuthorizationError(403, "You do not have access to this transaction.");
  return { user, transaction: tx, db } as const;
}

export async function requireDossierAccess(transactionId: string) {
  const { user, db } = await requireAuthenticatedUser();
  const { data: tx, error } = await db.from("transactions").select("id, auth_user_id").eq("id", transactionId).maybeSingle();
  if (error) throw new AuthorizationError(500, "Unable to check dossier access.");
  if (!tx) throw new AuthorizationError(404, "Transaction not found.");
  if (tx.auth_user_id === user.id) return { user, transaction: tx, db } as const;
  const { data: link, error: linkError } = await db.from("guardian_links").select("guardian_auth_user_id, status, can_view_dossiers").eq("protected_auth_user_id", tx.auth_user_id).eq("guardian_auth_user_id", user.id).eq("status", "active").eq("can_view_dossiers", true).maybeSingle();
  if (linkError) throw new AuthorizationError(500, "Unable to check Guardian dossier access.");
  if (!link) throw new AuthorizationError(403, "You do not have dossier access.");
  return { user, transaction: tx, db } as const;
}

export async function requireGuardianAccess(protectedUserId: string, _permission: string) {
  const { user, db } = await requireAuthenticatedUser();
  const { data, error } = await db.from("guardian_links").select("protected_auth_user_id, guardian_auth_user_id, status, can_view_transactions, can_view_dossiers, can_block, can_allow").eq("protected_auth_user_id", protectedUserId).eq("guardian_auth_user_id", user.id).eq("status", "active").maybeSingle();
  if (error) throw new AuthorizationError(500, "Unable to check Guardian access.");
  if (!data || (data as Record<string, unknown>)[_permission] === false) throw new AuthorizationError(403, "You do not have Guardian access.");
  return { user, db, link: data } as const;
}

export async function requireAuthenticatedGuardianLinks() {
  const { user, db } = await requireAuthenticatedUser();
  const { data, error } = await db.from("guardian_links").select("protected_auth_user_id, can_view_transactions, status").eq("guardian_auth_user_id", user.id).eq("status", "active").eq("can_view_transactions", true);
  if (error) throw new AuthorizationError(500, "Unable to load Guardian relationships.");
  return { user, db, links: data ?? [] } as const;
}
