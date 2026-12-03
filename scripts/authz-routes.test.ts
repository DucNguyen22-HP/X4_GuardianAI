import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ actor: null as string | null, dbError: false }));
const users = { a: "00000000-0000-0000-0000-00000000000a", b: "00000000-0000-0000-0000-00000000000b", g: "00000000-0000-0000-0000-00000000000c" };
const tx = { a: "10000000-0000-0000-0000-00000000000a", b: "10000000-0000-0000-0000-00000000000b" };
const legacy = new Map([[users.a, { legacy_id: "user_a", identity_kind: "user" }], [users.b, { legacy_id: "user_b", identity_kind: "user" }], [users.g, { legacy_id: "guardian_a", identity_kind: "guardian" }]]);
class MockAuthorizationError extends Error { constructor(public status: number, message: string) { super(message); } }

vi.mock("@/lib/auth", () => ({
  AuthorizationError: MockAuthorizationError,
  requireAuthenticatedUser: async () => { if (!state.actor) throw new MockAuthorizationError(401, "Authentication required."); return { user: { id: state.actor }, db: fakeDb } as never; },
  resolveLegacyIdentity: async (id: string) => { if (state.dbError) throw new Error("DB"); return legacy.get(id) ?? null; },
  requireTransactionAccess: async (id: string) => { if (!state.actor) throw new MockAuthorizationError(401, "Authentication required."); if (state.dbError) throw new MockAuthorizationError(500, "DB"); const owner = id === tx.a ? users.a : users.b; if (owner !== state.actor && state.actor !== users.g) throw new MockAuthorizationError(403, "Forbidden"); return { user: { id: state.actor }, db: fakeDb, transaction: { id } }; },
  requireDossierAccess: async (id: string) => { if (!state.actor) throw new MockAuthorizationError(401, "Authentication required."); if (id === tx.b && state.actor === users.a) throw new MockAuthorizationError(403, "Forbidden"); return { user: { id: state.actor }, db: fakeDb }; },
  requireAuthenticatedGuardianLinks: async () => { if (!state.actor) throw new MockAuthorizationError(401, "Authentication required."); if (state.actor !== users.g) return { user: { id: state.actor }, db: fakeDb, links: [] }; return { user: { id: state.actor }, db: fakeDb, links: [{ protected_auth_user_id: users.a }] }; },
}));

const fakeDb = { from: (table: string) => { const query = { data: table === "transactions" ? [] : null, error: null as Error | null }; const builder = { eq: () => builder, in: () => builder, maybeSingle: async () => query, then: (resolve: (value: unknown) => unknown) => Promise.resolve(query).then(resolve) }; return { select: () => builder }; } };
vi.mock("@/lib/transactions", () => ({ AppError: class AppError extends Error { constructor(public status: number, message: string) { super(message); } }, getWalletView: async (id: string) => ({ user_id: id, display_name: id, balance: 1, recent: [] }), getTransaction: async (id: string) => ({ id, user_id: id === tx.a ? "user_a" : "user_b", amount: 1, recipient_account: "x", status: "pending", verdict: "review", reasons: [], qa_history: [], created_at: "2025-01-01", updated_at: "2025-01-01" }), mapDbTransaction: (row: unknown) => row }));
vi.mock("@/lib/dossier", () => ({ getDossierByTransactionId: async (id: string) => ({ id: `d-${id}`, transaction_id: id, entities: { account: "x", amount: 1 }, scam_type: "x", evidence: [], blacklisted: true, created_at: "2025-01-01" }), listDossiers: async () => ({ items: [], next_cursor: null, has_more: false }) }));

const { GET: wallet } = await import("../app/api/wallet/route");
const { GET: transaction } = await import("../app/api/transactions/[id]/route");
const { GET: dossier } = await import("../app/api/dossier/route");
const { GET: pending } = await import("../app/api/guardian/pending/route");
const { GET: dossiers } = await import("../app/api/dossiers/route");
const response = async (r: Response) => ({ status: r.status, body: await r.json() });

describe("protected GET route handlers", () => {
  beforeEach(() => { state.actor = null; state.dbError = false; });
  it("returns 401 for unauthenticated wallet and pending", async () => { expect((await response(await wallet(new Request("http://x/api/wallet")))).status).toBe(401); expect((await response(await pending(new Request("http://x/api/guardian/pending")))).status).toBe(401); });
  it("protects owner wallet and ignores user_id override", async () => { state.actor = users.a; const r = await response(await wallet(new Request("http://x/api/wallet?user_id=user_b"))); expect(r.status).toBe(200); expect(r.body.user_id).toBe("user_a"); });
  it("protects transaction and dossier ownership", async () => { state.actor = users.a; expect((await response(await transaction(new Request("http://x"), { params: { id: tx.a } }))).status).toBe(200); expect((await response(await transaction(new Request("http://x"), { params: { id: tx.b } }))).status).toBe(403); expect((await response(await dossier(new Request(`http://x/api/dossier?transaction_id=${tx.b}`)))).status).toBe(403); });
  it("allows linked Guardian pending and dossier scope only", async () => { state.actor = users.g; expect((await response(await pending(new Request("http://x/api/guardian/pending?guardian_id=other")))).status).toBe(200); expect((await response(await dossiers(new Request("http://x/api/dossiers?guardian_id=other")))).status).toBe(200); state.actor = users.b; expect((await response(await pending(new Request("http://x/api/guardian/pending?guardian_id=guardian_a")))).status).toBe(200); });
  it("fails closed on authorization lookup errors and missing mapping", async () => { state.actor = users.a; state.dbError = true; expect((await response(await wallet(new Request("http://x")))).status).toBe(500); state.actor = "00000000-0000-0000-0000-00000000000d"; state.dbError = false; expect((await response(await dossiers(new Request("http://x")))).status).toBe(403); });
});