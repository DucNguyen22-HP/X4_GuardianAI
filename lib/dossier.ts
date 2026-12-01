import { chatJSON, isConfigured } from "@/lib/llm";
import { addBlacklist, findBlacklist, sb } from "@/lib/store";
import { AppError, getTransaction } from "@/lib/transactions";
import type { DossierResponse, Transaction } from "@/lib/types";

const LLM_SUMMARY_TIMEOUT_MS = 15_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DbDossierRow = {
  id: string;
  transaction_id: string;
  scam_type?: string | null;
  entities?: unknown;
  evidence?: unknown;
  created_at: string;
};

const g = globalThis as typeof globalThis & {
  __dossierSummaryCache?: Map<string, string>;
  __dossierMem?: Map<string, DossierResponse>;
  __communityBlacklistMem?: Array<{ account?: string | null; phone?: string | null; source: string; scam_type?: string }>;
};
g.__dossierSummaryCache ??= new Map();
g.__dossierMem ??= new Map();
g.__communityBlacklistMem ??= [];

function buildFallbackSummary(
  tx: Pick<Transaction, "amount" | "recipient_account">,
  scamType: string
): string {
  const formattedAmount = Number(tx.amount).toLocaleString("vi-VN");
  return `Giao dịch chuyển ${formattedAmount} VND tới tài khoản ${tx.recipient_account} đã bị Giám hộ chặn do dấu hiệu lừa đảo (${scamType}). Tài khoản nhận đã được đưa vào danh sách đen cộng đồng để cảnh báo và bảo vệ các người dùng khác.`;
}

async function generateSummary(
  tx: Transaction,
  scamType: string,
  evidence: string[],
  riskScore?: number
): Promise<string> {
  const fallback = buildFallbackSummary(tx, scamType);
  if (!isConfigured()) {
    return fallback;
  }

  const factPayload = {
    amount_vnd: tx.amount,
    recipient_account: tx.recipient_account,
    ...(tx.recipient_phone ? { recipient_phone: tx.recipient_phone } : {}),
    ...(tx.recipient_name ? { recipient_name: tx.recipient_name } : {}),
    scam_type: scamType,
    ...(typeof riskScore === "number" ? { risk_score: riskScore } : {}),
    evidence,
  };

  const systemPrompt =
    "Bạn là trợ lý tổng hợp hồ sơ cảnh báo lừa đảo tài chính. Hãy viết đúng 2-3 câu ngắn gọn bằng tiếng Việt tóm tắt sự việc CHỈ dựa trên dữ liệu JSON được cung cấp. Tuyệt đối không tự bịa thêm số tài khoản, số điện thoại, tên người, thời gian hay chi tiết nào không có trong dữ liệu. Trả về JSON {\"summary\": \"...\"}.";

  try {
    const llmPromise = chatJSON<{ summary?: string }>(
      systemPrompt,
      JSON.stringify(factPayload),
      {
        type: "object",
        properties: {
          summary: { type: "string", description: "Tóm tắt 2-3 câu tiếng Việt" },
        },
        required: ["summary"],
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("LLM summary timeout 15s")), LLM_SUMMARY_TIMEOUT_MS)
    );

    const res = await Promise.race([llmPromise, timeoutPromise]);
    const text = typeof res?.summary === "string" ? res.summary.trim() : "";
    return text || fallback;
  } catch (err) {
    console.warn("[dossier.generateSummary] fallback:", err instanceof Error ? err.message : String(err));
    return fallback;
  }
}

async function ensureBlacklistEntry(
  field: "account" | "phone",
  value: string,
  scamType: string
): Promise<void> {
  const clean = value.trim();
  if (!clean) return;

  if (sb) {
    // Không dùng upsert vì blacklist có unique index một phần: select trước rồi insert, bỏ qua 23505
    const { data: existing, error: selErr } = await sb
      .from("blacklist")
      .select("id")
      .eq(field, clean)
      .limit(1)
      .maybeSingle();

    if (selErr) {
      throw new Error(`Lỗi kiểm tra blacklist (${field}): ${selErr.message}`);
    }
    if (existing) return;

    const row: { account: string | null; phone: string | null; source: string; scam_type: string } =
      field === "account"
        ? { account: clean, phone: null, source: "community", scam_type: scamType }
        : { account: null, phone: clean, source: "community", scam_type: scamType };

    const { error: insErr } = await sb.from("blacklist").insert(row);
    if (insErr && insErr.code !== "23505") {
      throw new Error(`Lỗi thêm blacklist (${field}): ${insErr.message}`);
    }
    return;
  }

  const bl = await findBlacklist(
    field === "account" ? clean : undefined,
    field === "phone" ? clean : undefined
  );
  if ((field === "account" && !bl.acc) || (field === "phone" && !bl.ph)) {
    await addBlacklist({
      [field]: clean,
      source: "community",
      scam_type: scamType,
    });
  }
}

async function addCommunityBlacklist(
  account: string,
  phone: string | undefined,
  scamType: string
): Promise<void> {
  await ensureBlacklistEntry("account", account, scamType);
  if (phone && phone.trim()) {
    await ensureBlacklistEntry("phone", phone, scamType);
  }
}

function mapDbDossier(
  row: DbDossierRow,
  tx: Pick<Transaction, "amount" | "recipient_account" | "recipient_phone" | "recipient_name" | "risk_score" | "final_risk"> | null,
  summaryOverride?: string
): DossierResponse {
  const rawEntities =
    typeof row.entities === "object" && row.entities !== null
      ? (row.entities as { account?: string; phone?: string; name?: string; amount?: number })
      : {};

  const entities = {
    account: rawEntities.account || tx?.recipient_account || "",
    ...(rawEntities.phone || tx?.recipient_phone ? { phone: rawEntities.phone || tx?.recipient_phone } : {}),
    ...(rawEntities.name || tx?.recipient_name ? { name: rawEntities.name || tx?.recipient_name } : {}),
    amount: typeof rawEntities.amount === "number" ? rawEntities.amount : Number(tx?.amount ?? 0),
  };

  const evidence = Array.isArray(row.evidence)
    ? row.evidence.filter((x): x is string => typeof x === "string")
    : [];

  const scamType = row.scam_type?.trim() || "Khác";
  const riskScore = tx ? (tx.final_risk ?? tx.risk_score) : undefined;
  const cachedSummary = g.__dossierSummaryCache!.get(row.transaction_id);
  const summary =
    summaryOverride ||
    cachedSummary ||
    buildFallbackSummary(
      { amount: entities.amount, recipient_account: entities.account },
      scamType
    );

  return {
    id: row.id,
    transaction_id: row.transaction_id,
    ...(typeof riskScore === "number" ? { risk_score: riskScore } : {}),
    summary,
    entities,
    scam_type: scamType,
    evidence,
    blacklisted: true,
    created_at: row.created_at,
  };
}

export async function createDossierForTransaction(tx: Transaction): Promise<DossierResponse> {
  const scamType = tx.scam_type?.trim() || "Khác";
  const evidence =
    tx.evidence_quotes && tx.evidence_quotes.length > 0
      ? tx.evidence_quotes
      : tx.reasons ?? [];
  const riskScore = tx.final_risk ?? tx.risk_score;
  const entities = {
    account: tx.recipient_account,
    ...(tx.recipient_phone ? { phone: tx.recipient_phone } : {}),
    ...(tx.recipient_name ? { name: tx.recipient_name } : {}),
    amount: tx.amount,
  };

  if (sb) {
    // 1. Idempotent: select trước trên dossiers (không dùng upsert)
    const { data: existing, error: selErr } = await sb
      .from("dossiers")
      .select("*")
      .eq("transaction_id", tx.id)
      .maybeSingle();

    if (selErr) {
      throw new AppError(500, `Không thể kiểm tra hồ sơ hiện có: ${selErr.message}`);
    }

    if (existing) {
      await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);
      return mapDbDossier(existing as DbDossierRow, tx);
    }

    // 2. Tạo tóm tắt (LLM có timeout 15s, lỗi tự fallback)
    const summary = await generateSummary(tx, scamType, evidence, riskScore);
    g.__dossierSummaryCache!.set(tx.id, summary);

    // 3. Insert vào dossiers, bỏ qua lỗi 23505 nếu có request song song
    const { data: inserted, error: insErr } = await sb
      .from("dossiers")
      .insert({
        transaction_id: tx.id,
        scam_type: scamType,
        entities,
        evidence,
      })
      .select("*")
      .single();

    if (insErr) {
      if (insErr.code === "23505") {
        const { data: retryExisting } = await sb
          .from("dossiers")
          .select("*")
          .eq("transaction_id", tx.id)
          .maybeSingle();
        if (retryExisting) {
          await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);
          return mapDbDossier(retryExisting as DbDossierRow, tx, summary);
        }
      }
      throw new AppError(500, `Không thể lưu hồ sơ: ${insErr.message}`);
    }

    // 4. Đưa account & phone vào blacklist cộng đồng
    await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);

    return mapDbDossier(inserted as DbDossierRow, tx, summary);
  }

  // Fallback bộ nhớ tạm
  const existingMem = g.__dossierMem!.get(tx.id);
  if (existingMem) {
    await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);
    return existingMem;
  }

  const summary = await generateSummary(tx, scamType, evidence, riskScore);
  const dossier: DossierResponse = {
    id: crypto.randomUUID(),
    transaction_id: tx.id,
    ...(typeof riskScore === "number" ? { risk_score: riskScore } : {}),
    summary,
    entities,
    scam_type: scamType,
    evidence,
    blacklisted: true,
    created_at: new Date().toISOString(),
  };
  g.__dossierMem!.set(tx.id, dossier);
  await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);
  return dossier;
}

export async function getDossierByTransactionId(transactionId: string): Promise<DossierResponse | null> {
  const cleanId = transactionId.trim();
  if (!cleanId) return null;

  if (sb) {
    if (!UUID_RE.test(cleanId)) {
      return null;
    }

    const { data: row, error } = await sb
      .from("dossiers")
      .select("*")
      .eq("transaction_id", cleanId)
      .maybeSingle();

    if (error) {
      throw new AppError(500, `Không thể truy vấn hồ sơ: ${error.message}`);
    }
    if (!row) return null;

    const tx = await getTransaction(cleanId).catch(() => null);
    return mapDbDossier(row as DbDossierRow, tx);
  }

  return g.__dossierMem!.get(cleanId) ?? null;
}
