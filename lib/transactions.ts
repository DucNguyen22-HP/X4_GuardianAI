import { createDossierForTransaction } from "@/lib/dossier";
import { screen } from "@/lib/rules";
import { findBlacklist, getWallet, sb } from "@/lib/store";
import type {
  CreateTransactionRequest,
  CreateTransactionResponse,
  GuardianDecisionResponse,
  GuardianPendingResponse,
  Transaction,
  TxStatus,
  Verdict,
  WalletResponse,
} from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AppError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type DbTxRow = {
  id: string;
  user_id: string;
  recipient_account: string;
  recipient_phone?: string | null;
  recipient_name?: string | null;
  amount: number | string;
  note?: string | null;
  status: string;
  verdict?: string | null;
  reasons?: unknown;
  risk_score?: number | null;
  scam_type?: string | null;
  transcript?: string | null;
  evidence_quotes?: unknown;
  qa_history?: unknown;
  final_risk?: number | null;
  guardian_id?: string | null;
  guardian_decision?: string | null;
  guardian_decided_at?: string | null;
  created_at: string;
  updated_at?: string | null;
};

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === "string");
}

function toQaHistory(val: unknown): { q: string; a: string | null }[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is { q: unknown; a?: unknown } => typeof x === "object" && x !== null && "q" in x)
    .map((x) => ({
      q: typeof x.q === "string" ? x.q : String(x.q ?? ""),
      a: typeof x.a === "string" ? x.a : null,
    }));
}

function normalizeStatus(status: string): TxStatus {
  if (status === "blocked" || status === "completed" || status === "pending") {
    return status;
  }
  return "pending";
}

function normalizeVerdict(verdict?: string | null, status?: string): Verdict {
  if (verdict === "allow" || verdict === "block" || verdict === "review") {
    return verdict;
  }
  if (status === "completed") return "allow";
  if (status === "blocked") return "block";
  return "review";
}

export function mapDbTransaction(row: DbTxRow): Transaction {
  const status = normalizeStatus(row.status);
  const verdict = normalizeVerdict(row.verdict, status);
  const evidenceQuotes = toStringArray(row.evidence_quotes);

  return {
    id: row.id,
    user_id: row.user_id,
    recipient_account: row.recipient_account,
    ...(row.recipient_phone ? { recipient_phone: row.recipient_phone } : {}),
    ...(row.recipient_name ? { recipient_name: row.recipient_name } : {}),
    amount: Number(row.amount),
    ...(row.note ? { note: row.note } : {}),
    status,
    verdict,
    reasons: toStringArray(row.reasons),
    ...(typeof row.risk_score === "number" ? { risk_score: row.risk_score } : {}),
    ...(row.scam_type ? { scam_type: row.scam_type } : {}),
    ...(row.transcript ? { transcript: row.transcript } : {}),
    ...(evidenceQuotes.length > 0 ? { evidence_quotes: evidenceQuotes } : {}),
    qa_history: toQaHistory(row.qa_history),
    ...(typeof row.final_risk === "number" ? { final_risk: row.final_risk } : {}),
    ...(row.guardian_id ? { guardian_id: row.guardian_id } : {}),
    ...(row.guardian_decision === "block" || row.guardian_decision === "allow"
      ? { guardian_decision: row.guardian_decision }
      : {}),
    ...(row.guardian_decided_at ? { guardian_decided_at: row.guardian_decided_at } : {}),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
  };
}

// In-memory fallback khi không cấu hình Supabase
const memGlobal = globalThis as typeof globalThis & {
  __txMem?: Map<string, Transaction>;
  __walletMem?: Map<string, { display_name: string; balance: number }>;
};
memGlobal.__txMem ??= new Map();
memGlobal.__walletMem ??= new Map([
  ["user_a", { display_name: "Bác Lan (người dùng cần bảo vệ)", balance: 20_000_000 }],
  ["user_b", { display_name: "Anh Minh (nạn nhân thứ hai)", balance: 15_000_000 }],
  ["guardian_a", { display_name: "Chị Hoa (người giám hộ của Bác Lan)", balance: 50_000_000 }],
]);

export async function applyCompleted(userId: string, amount: number): Promise<number> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(400, "Số tiền trừ ví không hợp lệ.");
  }

  if (sb) {
    const { data: wallet, error: readErr } = await sb
      .from("wallets")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();

    if (readErr) {
      throw new AppError(500, `Không thể đọc số dư ví: ${readErr.message}`);
    }
    if (!wallet) {
      throw new AppError(404, "Không tìm thấy ví người dùng.");
    }

    const currentBalance = Number(wallet.balance);
    if (amount > currentBalance) {
      throw new AppError(400, "Số dư không đủ");
    }

    const nextBalance = currentBalance - amount;
    const { error: updErr } = await sb
      .from("wallets")
      .update({ balance: nextBalance })
      .eq("user_id", userId);

    if (updErr) {
      throw new AppError(500, `Không thể cập nhật số dư ví: ${updErr.message}`);
    }
    return nextBalance;
  }

  const w = memGlobal.__walletMem!.get(userId);
  if (!w) {
    throw new AppError(404, "Không tìm thấy ví người dùng.");
  }
  if (amount > w.balance) {
    throw new AppError(400, "Số dư không đủ");
  }
  w.balance -= amount;
  return w.balance;
}

export async function createTransaction(input: CreateTransactionRequest): Promise<CreateTransactionResponse> {
  const userId = input.user_id.trim();
  const recipientAccount = input.recipient_account.trim();
  const recipientPhone = input.recipient_phone?.trim() || undefined;
  const recipientName = input.recipient_name?.trim() || undefined;
  const note = input.note?.trim() || undefined;

  if (sb) {
    // 1. Kiểm tra ví và số dư thật từ Supabase
    const { data: walletRow, error: walletErr } = await sb
      .from("wallets")
      .select("user_id, balance")
      .eq("user_id", userId)
      .maybeSingle();

    if (walletErr) {
      throw new AppError(500, `Không thể kiểm tra ví người dùng: ${walletErr.message}`);
    }
    if (!walletRow) {
      throw new AppError(404, "Không tìm thấy ví người dùng.");
    }

    const balance = Number(walletRow.balance);
    if (input.amount > balance) {
      throw new AppError(400, "Số dư không đủ");
    }

    // 2. Lấy danh sách STK quen, blacklist và người giám hộ liên kết
    const [{ data: completedRows, error: txErr }, bl, { data: linkRow }] = await Promise.all([
      sb
        .from("transactions")
        .select("recipient_account")
        .eq("user_id", userId)
        .eq("status", "completed"),
      findBlacklist(recipientAccount, recipientPhone),
      sb
        .from("guardian_links")
        .select("guardian_user")
        .eq("protected_user", userId)
        .limit(1)
        .maybeSingle(),
    ]);

    if (txErr) {
      throw new AppError(500, `Không thể đọc lịch sử giao dịch: ${txErr.message}`);
    }

    const knownRecipients = (completedRows ?? []).map((r: { recipient_account: string }) => r.recipient_account);

    // 3. Server tự chạy lại logic screen
    const screenRes = screen(
      {
        user_id: userId,
        recipient_account: recipientAccount,
        recipient_phone: recipientPhone,
        recipient_name: recipientName,
        amount: input.amount,
        note,
        hour: input.hour,
      },
      {
        balance,
        knownRecipients,
        blacklistAccount: bl.acc,
        blacklistPhone: bl.ph,
      }
    );

    const status: TxStatus =
      screenRes.verdict === "allow"
        ? "completed"
        : screenRes.verdict === "block"
          ? "blocked"
          : "pending";

    const now = new Date().toISOString();
    const guardianId = linkRow?.guardian_user ?? null;

    // 4. Lưu giao dịch vào Supabase
    const { data: inserted, error: insertErr } = await sb
      .from("transactions")
      .insert({
        user_id: userId,
        recipient_account: recipientAccount,
        recipient_phone: recipientPhone ?? null,
        recipient_name: recipientName ?? null,
        amount: input.amount,
        note: note ?? null,
        status,
        verdict: screenRes.verdict,
        reasons: screenRes.reasons,
        qa_history: [],
        guardian_id: guardianId,
        ...(input.auth_user_id ? { auth_user_id: input.auth_user_id } : {}),
        updated_at: now,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      throw new AppError(500, `Không thể tạo giao dịch: ${insertErr?.message || "Lỗi không xác định"}`);
    }

    // 5. Nếu verdict = allow -> status completed -> trừ số dư ví
    if (status === "completed") {
      await applyCompleted(userId, input.amount);
    }

    return {
      transaction: mapDbTransaction(inserted as DbTxRow),
      screen: screenRes,
    };
  }

  // Fallback bộ nhớ tạm khi không có Supabase
  const walletMem = memGlobal.__walletMem!.get(userId);
  if (!walletMem) {
    throw new AppError(404, "Không tìm thấy ví người dùng.");
  }
  if (input.amount > walletMem.balance) {
    throw new AppError(400, "Số dư không đủ");
  }

  const [walletCtx, bl] = await Promise.all([
    getWallet(userId),
    findBlacklist(recipientAccount, recipientPhone),
  ]);

  const screenRes = screen(
    {
      user_id: userId,
      recipient_account: recipientAccount,
      recipient_phone: recipientPhone,
      recipient_name: recipientName,
      amount: input.amount,
      note,
      hour: input.hour,
    },
    {
      balance: walletMem.balance,
      knownRecipients: walletCtx.known,
      blacklistAccount: bl.acc,
      blacklistPhone: bl.ph,
    }
  );

  const status: TxStatus =
    screenRes.verdict === "allow"
      ? "completed"
      : screenRes.verdict === "block"
        ? "blocked"
        : "pending";

  if (status === "completed") {
    await applyCompleted(userId, input.amount);
  }

  const now = new Date().toISOString();
  const tx: Transaction = {
    id: crypto.randomUUID(),
    user_id: userId,
    recipient_account: recipientAccount,
    ...(recipientPhone ? { recipient_phone: recipientPhone } : {}),
    ...(recipientName ? { recipient_name: recipientName } : {}),
    amount: input.amount,
    ...(note ? { note } : {}),
    status,
    verdict: screenRes.verdict,
    reasons: screenRes.reasons,
    qa_history: [],
    created_at: now,
    updated_at: now,
  };
  memGlobal.__txMem!.set(tx.id, tx);

  return {
    transaction: tx,
    screen: screenRes,
  };
}

export async function getTransaction(id: string): Promise<Transaction | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;

  if (sb) {
    if (!UUID_RE.test(cleanId)) {
      return null;
    }

    const { data, error } = await sb
      .from("transactions")
      .select("*")
      .eq("id", cleanId)
      .maybeSingle();

    if (error) {
      throw new AppError(500, `Không thể truy vấn giao dịch: ${error.message}`);
    }
    if (!data) return null;

    return mapDbTransaction(data as DbTxRow);
  }

  return memGlobal.__txMem!.get(cleanId) ?? null;
}

export async function getWalletView(userId: string): Promise<WalletResponse | null> {
  const cleanUserId = userId.trim();
  if (!cleanUserId) return null;

  if (sb) {
    const [{ data: walletRow, error: walletErr }, { data: txRows, error: txErr }] = await Promise.all([
      sb
        .from("wallets")
        .select("user_id, display_name, balance")
        .eq("user_id", cleanUserId)
        .maybeSingle(),
      sb
        .from("transactions")
        .select("*")
        .eq("user_id", cleanUserId)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    if (walletErr) {
      throw new AppError(500, `Không thể đọc thông tin ví: ${walletErr.message}`);
    }
    if (txErr) {
      throw new AppError(500, `Không thể đọc lịch sử giao dịch ví: ${txErr.message}`);
    }
    if (!walletRow) return null;

    return {
      user_id: walletRow.user_id,
      display_name: walletRow.display_name || walletRow.user_id,
      balance: Number(walletRow.balance),
      recent: (txRows ?? []).map((row) => mapDbTransaction(row as DbTxRow)),
    };
  }

  const walletMem = memGlobal.__walletMem!.get(cleanUserId);
  if (!walletMem) return null;

  const recent = Array.from(memGlobal.__txMem!.values())
    .filter((t) => t.user_id === cleanUserId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10);

  return {
    user_id: cleanUserId,
    display_name: walletMem.display_name,
    balance: walletMem.balance,
    recent,
  };
}

export async function getGuardianPending(
  guardianId: string,
  status: "pending" | "all" = "pending"
): Promise<GuardianPendingResponse> {
  const cleanGuardianId = guardianId.trim();
  if (!cleanGuardianId) {
    return { items: [] };
  }

  if (sb) {
    const { data: links, error: linkErr } = await sb
      .from("guardian_links")
      .select("protected_user")
      .eq("guardian_user", cleanGuardianId);

    if (linkErr) {
      throw new AppError(500, `Không thể đọc danh sách người được bảo vệ: ${linkErr.message}`);
    }

    const protectedUsers = (links ?? [])
      .map((r: { protected_user: string }) => r.protected_user)
      .filter((u): u is string => Boolean(u));

    if (protectedUsers.length === 0) {
      return { items: [] };
    }

    const [{ data: walletRows, error: wErr }, txQueryRes] = await Promise.all([
      sb
        .from("wallets")
        .select("user_id, display_name")
        .in("user_id", protectedUsers),
      (() => {
        let q = sb
          .from("transactions")
          .select("*")
          .in("user_id", protectedUsers)
          .order("created_at", { ascending: false });
        if (status === "pending") {
          q = q.eq("status", "pending");
        }
        return q;
      })(),
    ]);

    if (wErr) {
      throw new AppError(500, `Không thể đọc thông tin ví người được bảo vệ: ${wErr.message}`);
    }
    if (txQueryRes.error) {
      throw new AppError(500, `Không thể đọc danh sách giao dịch: ${txQueryRes.error.message}`);
    }

    const displayNameMap = new Map<string, string>();
    for (const w of walletRows ?? []) {
      const row = w as { user_id: string; display_name?: string | null };
      if (row.display_name) {
        displayNameMap.set(row.user_id, row.display_name);
      }
    }

    const items: Transaction[] = (txQueryRes.data ?? []).map((row) => {
      const tx = mapDbTransaction(row as DbTxRow);
      const displayName = displayNameMap.get(tx.user_id);
      return displayName ? { ...tx, user_display_name: displayName } : tx;
    });

    return { items };
  }

  // Fallback bộ nhớ tạm
  const protectedMem = cleanGuardianId === "guardian_a" ? ["user_a"] : [];
  if (protectedMem.length === 0) return { items: [] };

  const items = Array.from(memGlobal.__txMem!.values())
    .filter((t) => protectedMem.includes(t.user_id) && (status === "all" || t.status === "pending"))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((t) => {
      const w = memGlobal.__walletMem!.get(t.user_id);
      return w?.display_name ? { ...t, user_display_name: w.display_name } : t;
    });

  return { items };
}

export async function decideTransaction(
  id: string,
  guardianId: string,
  decision: "block" | "allow",
  guardianAuthUserId?: string
): Promise<GuardianDecisionResponse> {
  const cleanId = id.trim();
  const cleanGuardianId = guardianId.trim();

  if (!cleanId) {
    throw new AppError(400, "Thiếu mã giao dịch (id).");
  }

  if (sb) {
    if (!UUID_RE.test(cleanId)) {
      throw new AppError(404, "Không tìm thấy giao dịch.");
    }

    const { data: txRow, error: txErr } = await sb
      .from("transactions")
      .select("*")
      .eq("id", cleanId)
      .maybeSingle();

    if (txErr) {
      throw new AppError(500, `Không thể đọc giao dịch: ${txErr.message}`);
    }
    if (!txRow) {
      throw new AppError(404, "Không tìm thấy giao dịch.");
    }

    const tx = mapDbTransaction(txRow as DbTxRow);

    // Kiểm tra quyền giám hộ (ưu tiên auth UUID khi có phiên đăng nhập)
    const txAuthUserId = (txRow as DbTxRow & { auth_user_id?: string | null }).auth_user_id;
    let linkQuery = sb.from("guardian_links").select("id, guardian_user, guardian_auth_user_id");
    if (guardianAuthUserId && txAuthUserId) {
      linkQuery = linkQuery
        .eq("protected_auth_user_id", txAuthUserId)
        .eq("guardian_auth_user_id", guardianAuthUserId)
        .eq("status", "active");
    } else {
      linkQuery = linkQuery
        .eq("protected_user", tx.user_id)
        .eq("guardian_user", cleanGuardianId);
    }
    const { data: linkRow, error: linkErr } = await linkQuery.maybeSingle();

    if (linkErr) {
      throw new AppError(500, `Không thể kiểm tra quyền giám hộ: ${linkErr.message}`);
    }
    if (!linkRow) {
      throw new AppError(403, "Bạn không có quyền giám hộ cho giao dịch này.");
    }

    if (tx.status !== "pending") {
      throw new AppError(409, "Giao dịch đã được xử lý trước đó.");
    }

    if (decision === "allow") {
      const { data: walletRow, error: wErr } = await sb
        .from("wallets")
        .select("balance")
        .eq("user_id", tx.user_id)
        .maybeSingle();

      if (wErr) {
        throw new AppError(500, `Không thể kiểm tra số dư ví: ${wErr.message}`);
      }
      if (!walletRow) {
        throw new AppError(404, "Không tìm thấy ví người dùng.");
      }
      if (tx.amount > Number(walletRow.balance)) {
        throw new AppError(409, "Số dư không đủ");
      }
    }

    const now = new Date().toISOString();
    const nextStatus: TxStatus = decision === "block" ? "blocked" : "completed";

    // Cập nhật có điều kiện để chống bấm đồng thời 2 lần
    const { data: updatedRow, error: updErr } = await sb
      .from("transactions")
      .update({
        status: nextStatus,
        guardian_id: cleanGuardianId,
        ...(guardianAuthUserId ? { guardian_auth_user_id: guardianAuthUserId } : {}),
        guardian_decision: decision,
        guardian_decided_at: now,
        updated_at: now,
      })
      .eq("id", cleanId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (updErr) {
      throw new AppError(500, `Không thể cập nhật quyết định giao dịch: ${updErr.message}`);
    }
    if (!updatedRow) {
      throw new AppError(409, "Giao dịch đã được xử lý trước đó.");
    }

    const updatedTx = mapDbTransaction(updatedRow as DbTxRow);

    if (decision === "allow") {
      try {
        await applyCompleted(tx.user_id, tx.amount);
      } catch (err) {
        if (err instanceof AppError && err.status === 400) {
          throw new AppError(409, err.message);
        }
        throw err;
      }
      return { transaction: updatedTx };
    }

    try {
      const dossier = await createDossierForTransaction(updatedTx);
      return { transaction: updatedTx, dossier };
    } catch (err) {
      console.error("[decideTransaction] Lỗi tạo hồ sơ tự động:", err);
      return { transaction: updatedTx, dossier_error: true };
    }
  }

  // Fallback bộ nhớ tạm
  const txMem = memGlobal.__txMem!.get(cleanId);
  if (!txMem) {
    throw new AppError(404, "Không tìm thấy giao dịch.");
  }
  const allowedGuardian = txMem.user_id === "user_a" && cleanGuardianId === "guardian_a";
  if (!allowedGuardian) {
    throw new AppError(403, "Bạn không có quyền giám hộ cho giao dịch này.");
  }
  if (txMem.status !== "pending") {
    throw new AppError(409, "Giao dịch đã được xử lý trước đó.");
  }
  if (decision === "allow") {
    const w = memGlobal.__walletMem!.get(txMem.user_id);
    if (!w || txMem.amount > w.balance) {
      throw new AppError(409, "Số dư không đủ");
    }
    await applyCompleted(txMem.user_id, txMem.amount);
  }

  const now = new Date().toISOString();
  const updated: Transaction = {
    ...txMem,
    status: decision === "block" ? "blocked" : "completed",
    guardian_id: cleanGuardianId,
    guardian_decision: decision,
    guardian_decided_at: now,
    updated_at: now,
  };
  memGlobal.__txMem!.set(cleanId, updated);

  if (decision === "block") {
    try {
      const dossier = await createDossierForTransaction(updated);
      return { transaction: updated, dossier };
    } catch (err) {
      console.error("[decideTransaction] Lỗi tạo hồ sơ tự động:", err);
      return { transaction: updated, dossier_error: true };
    }
  }
  return { transaction: updated };
}

export async function saveTransactionAnalysis(
  transactionId: string,
  analysis: {
    transcript: string;
    risk_score: number;
    scam_type: string;
    evidence_quotes: string[];
  }
): Promise<void> {
  const cleanId = transactionId.trim();
  if (!cleanId) return;

  if (sb) {
    if (!UUID_RE.test(cleanId)) return;
    const { error } = await sb
      .from("transactions")
      .update({
        transcript: analysis.transcript,
        risk_score: analysis.risk_score,
        scam_type: analysis.scam_type,
        evidence_quotes: analysis.evidence_quotes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", cleanId);
    if (error) {
      console.warn("[saveTransactionAnalysis] Supabase update warning:", error.message);
    }
    return;
  }

  const txMem = memGlobal.__txMem!.get(cleanId);
  if (txMem) {
    memGlobal.__txMem!.set(cleanId, {
      ...txMem,
      transcript: analysis.transcript,
      risk_score: analysis.risk_score,
      scam_type: analysis.scam_type,
      evidence_quotes: analysis.evidence_quotes,
      updated_at: new Date().toISOString(),
    });
  }
}

export async function saveTransactionVerify(
  transactionId: string,
  qaHistory: { q: string; a: string | null }[],
  finalRisk?: number
): Promise<void> {
  const cleanId = transactionId.trim();
  if (!cleanId) return;

  const now = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    qa_history: qaHistory,
    updated_at: now,
  };
  if (typeof finalRisk === "number" && Number.isFinite(finalRisk)) {
    updatePayload.final_risk = Math.max(0, Math.min(100, Math.round(finalRisk)));
  }

  if (sb) {
    if (!UUID_RE.test(cleanId)) return;
    const { error } = await sb
      .from("transactions")
      .update(updatePayload)
      .eq("id", cleanId);
    if (error) {
      throw new AppError(500, `Không thể lưu lịch sử xác minh: ${error.message}`);
    }
    return;
  }

  const txMem = memGlobal.__txMem!.get(cleanId);
  if (txMem) {
    memGlobal.__txMem!.set(cleanId, {
      ...txMem,
      qa_history: qaHistory,
      ...(typeof updatePayload.final_risk === "number" ? { final_risk: updatePayload.final_risk } : {}),
      updated_at: now,
    });
  }
}
