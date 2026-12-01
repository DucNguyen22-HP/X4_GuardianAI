// Lớp dữ liệu: dùng Supabase nếu có env, ngược lại dùng bộ nhớ tạm (dev nhanh).
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
export const sb = url && key
  ? createClient(url, key, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    })
  : null;

export type BL = { account?: string | null; phone?: string | null; source: string; scam_type?: string };

const SEED_BLACKLIST: BL[] = [
  { account: "9704000011112222", phone: null, source: "seed", scam_type: "Giả danh công an" },
  { account: "9704000033334444", phone: null, source: "seed", scam_type: "Giả shipper" },
  { account: null, phone: "0900000001", source: "seed", scam_type: "Giả danh công an" },
];

const SEED_WALLETS = {
  user_a: { balance: 20_000_000, known: ["0011223344"] },
  user_b: { balance: 15_000_000, known: ["0055667788"] },
  guardian_a: { balance: 50_000_000, known: [] as string[] },
};

const SEED_TRANSACTIONS = [
  {
    user_id: "user_a",
    recipient_account: "0011223344",
    recipient_name: "TRAN THI HOA",
    amount: 500_000,
    status: "completed",
    verdict: "allow",
    reasons: [],
  },
  {
    user_id: "user_b",
    recipient_account: "0055667788",
    recipient_name: "LE VAN NAM",
    amount: 300_000,
    status: "completed",
    verdict: "allow",
    reasons: [],
  },
];

function createInitialMem() {
  return {
    blacklist: SEED_BLACKLIST.map((b) => ({ ...b })),
    wallets: {
      user_a: { balance: SEED_WALLETS.user_a.balance, known: [...SEED_WALLETS.user_a.known] },
      user_b: { balance: SEED_WALLETS.user_b.balance, known: [...SEED_WALLETS.user_b.known] },
    } as Record<string, { balance: number; known: string[] }>,
    transactions: SEED_TRANSACTIONS.map((t) => ({ ...t })),
    dossiers: [] as unknown[],
  };
}

// Dữ liệu tổng hợp (không phải STK thật)
const g = globalThis as typeof globalThis & {
  __mem?: ReturnType<typeof createInitialMem>;
  __supabaseFallbackActive?: boolean;
};
g.__mem ??= createInitialMem();
g.__supabaseFallbackActive ??= false;

export function isSupabaseFallbackActive(): boolean {
  return Boolean(g.__supabaseFallbackActive);
}

function markSupabaseFallback(fnName: string, err: unknown) {
  g.__supabaseFallbackActive = true;
  const msg = err instanceof Error ? err.message : typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : String(err);
  console.error(`[store.${fnName}] Supabase error, fallback to memory: ${msg}`);
}

export async function getWallet(user_id: string) {
  if (sb) {
    const [{ data: w, error: wErr }, { data: t, error: tErr }] = await Promise.all([
      sb.from("wallets").select("balance").eq("user_id", user_id).maybeSingle(),
      sb.from("transactions").select("recipient_account").eq("user_id", user_id).eq("status", "completed"),
    ]);
    if (!wErr && !tErr && w) {
      return { balance: Number(w.balance), known: (t ?? []).map((x: { recipient_account: string }) => x.recipient_account) };
    }
    if (wErr || tErr) {
      markSupabaseFallback("getWallet", wErr ?? tErr);
    }
  }
  return g.__mem!.wallets[user_id] ?? { balance: 10_000_000, known: [] };
}

export async function findBlacklist(account?: string, phone?: string) {
  let acc = null as null | { source: string; scam_type?: string };
  let ph = null as null | { source: string };
  if (sb) {
    let hasError = false;
    if (account) {
      const { data, error } = await sb.from("blacklist").select("source,scam_type").eq("account", account).limit(1).maybeSingle();
      if (error) {
        hasError = true;
        markSupabaseFallback("findBlacklist", error);
      } else if (data) {
        acc = data;
      }
    }
    if (phone) {
      const { data, error } = await sb.from("blacklist").select("source").eq("phone", phone).limit(1).maybeSingle();
      if (error) {
        hasError = true;
        markSupabaseFallback("findBlacklist", error);
      } else if (data) {
        ph = data;
      }
    }
    if (!hasError) return { acc, ph };
  }
  const list = g.__mem!.blacklist;
  acc = (account && list.find((b) => b.account === account)) || null;
  ph = (phone && list.find((b) => b.phone === phone)) || null;
  return { acc, ph };
}

export async function addBlacklist(e: BL) {
  if (sb) {
    const { error } = await sb.from("blacklist").insert(e);
    if (!error) return;
    markSupabaseFallback("addBlacklist", error);
  }
  g.__mem!.blacklist.push(e);
}

export async function resetDemo() {
  if (sb) {
    // 1. Xóa dossiers trước vì có khóa ngoại tham chiếu transactions(id)
    const { count: dosDeleted, error: dosErr } = await sb
      .from("dossiers")
      .delete({ count: "exact" })
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (dosErr) throw new Error(`Lỗi xóa dossiers: ${dosErr.message}`);

    // 2. Xóa transactions (tham chiếu wallets(user_id))
    const { count: txDeleted, error: txDelErr } = await sb
      .from("transactions")
      .delete({ count: "exact" })
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (txDelErr) throw new Error(`Lỗi xóa transactions: ${txDelErr.message}`);

    // 3. Chỉ xóa blacklist có source khác "seed" (KHÔNG xóa blacklist seed, wallets, guardian_links)
    const { count: blDeleted, error: blDelErr } = await sb
      .from("blacklist")
      .delete({ count: "exact" })
      .neq("source", "seed");
    if (blDelErr) throw new Error(`Lỗi xóa blacklist cộng đồng: ${blDelErr.message}`);

    // 4. Đặt lại số dư ví ban đầu (không xóa wallets)
    const walletEntries = Object.entries(SEED_WALLETS);
    for (const [userId, cfg] of walletEntries) {
      const { error: wErr } = await sb
        .from("wallets")
        .update({ balance: cfg.balance })
        .eq("user_id", userId);
      if (wErr) throw new Error(`Lỗi đặt lại số dư ví ${userId}: ${wErr.message}`);
    }

    // 5. Seed lại các giao dịch completed ban đầu cho user_a, user_b
    const { count: txSeeded, error: txInsErr } = await sb
      .from("transactions")
      .insert(SEED_TRANSACTIONS, { count: "exact" });
    if (txInsErr) throw new Error(`Lỗi seed transactions: ${txInsErr.message}`);

    return {
      ok: true,
      mode: "supabase" as const,
      reset: {
        dossiers: dosDeleted ?? 0,
        transactions_deleted: txDeleted ?? 0,
        transactions: txSeeded ?? SEED_TRANSACTIONS.length,
        blacklist_deleted: blDeleted ?? 0,
        wallets: walletEntries.length,
      },
    };
  }

  g.__mem = createInitialMem();
  return {
    ok: true,
    mode: "memory" as const,
    reset: {
      dossiers: g.__mem.dossiers.length,
      transactions_deleted: 0,
      transactions: g.__mem.transactions.length,
      blacklist_deleted: 0,
      wallets: Object.keys(SEED_WALLETS).length,
    },
  };
}
