import { waitUntil } from "@vercel/functions";
import { chatJSON, isConfigured } from "@/lib/llm";
import { addBlacklist, findBlacklist, sb } from "@/lib/store";
import { AppError, getTransaction } from "@/lib/transactions";
import type { DossierListItem, DossierListResponse, DossierResponse, Transaction } from "@/lib/types";

const LLM_SUMMARY_TIMEOUT_MS = 6_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;

type SummarySource = "template" | "ai";

type StoredEntities = {
  account?: string;
  phone?: string;
  name?: string;
  amount?: number;
  _summary?: string;
  _summary_source?: SummarySource;
};

type DbDossierRow = {
  id: string;
  transaction_id: string;
  scam_type?: string | null;
  entities?: unknown;
  evidence?: unknown;
  created_at: string;
};

const g = globalThis as typeof globalThis & {
  __dossierSummaryCache?: Map<string, { summary: string; source: SummarySource }>;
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

async function generateAISummary(
  tx: Transaction,
  scamType: string,
  evidence: string[],
  riskScore?: number
): Promise<string | null> {
  if (!isConfigured()) {
    return null;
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
    "Viết 2-3 câu ngắn tiếng Việt tóm tắt hồ sơ cảnh báo lừa đảo CHỈ từ JSON cung cấp, tuyệt đối không bịa thêm chi tiết. Trả về JSON {\"summary\":\"...\"}.";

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
      },
      {
        retries: 0,
        timeoutMs: LLM_SUMMARY_TIMEOUT_MS,
        noRateLimitWait: true,
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("LLM summary timeout 6s")), LLM_SUMMARY_TIMEOUT_MS)
    );

    const res = await Promise.race([llmPromise, timeoutPromise]);
    const text = typeof res?.summary === "string" ? res.summary.trim() : "";
    return text || null;
  } catch (err) {
    console.warn("[dossier.generateAISummary] keep template:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

function scheduleBackgroundSummaryUpgrade(params: {
  dossierId: string;
  tx: Transaction;
  scamType: string;
  evidence: string[];
  riskScore?: number;
  baseEntities: DossierResponse["entities"];
}) {
  if (!isConfigured()) return;

  const task = (async () => {
    const aiSummary = await generateAISummary(params.tx, params.scamType, params.evidence, params.riskScore);
    if (!aiSummary) return;

    g.__dossierSummaryCache!.set(params.tx.id, { summary: aiSummary, source: "ai" });

    if (sb) {
      const updatedEntities: StoredEntities = {
        ...params.baseEntities,
        _summary: aiSummary,
        _summary_source: "ai",
      };
      const { error } = await sb
        .from("dossiers")
        .update({ entities: updatedEntities })
        .eq("id", params.dossierId);
      if (error) {
        console.warn("[dossier.backgroundSummary] Supabase update warning:", error.message);
      }
      return;
    }

    const memDossier = g.__dossierMem!.get(params.tx.id);
    if (memDossier) {
      g.__dossierMem!.set(params.tx.id, {
        ...memDossier,
        summary: aiSummary,
        summary_source: "ai",
      });
    }
  })().catch((err) => {
    console.warn("[dossier.backgroundSummary] error:", err instanceof Error ? err.message : String(err));
  });

  try {
    waitUntil(task);
  } catch {
    // Không có môi trường Vercel -> promise đã tự chạy nền (unawaited)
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
  const tasks: Promise<void>[] = [ensureBlacklistEntry("account", account, scamType)];
  if (phone && phone.trim()) {
    tasks.push(ensureBlacklistEntry("phone", phone, scamType));
  }
  await Promise.all(tasks);
}

function sanitizeEntities(
  raw: Record<string, unknown>,
  tx?: Pick<Transaction, "amount" | "recipient_account" | "recipient_phone" | "recipient_name"> | null
): DossierResponse["entities"] {
  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!key.startsWith("_")) {
      cleaned[key] = val;
    }
  }
  const phone =
    (typeof cleaned.phone === "string" && cleaned.phone) || tx?.recipient_phone || undefined;
  const name =
    (typeof cleaned.name === "string" && cleaned.name) || tx?.recipient_name || undefined;

  return {
    account: (typeof cleaned.account === "string" && cleaned.account) || tx?.recipient_account || "",
    ...(phone ? { phone } : {}),
    ...(name ? { name } : {}),
    amount: typeof cleaned.amount === "number" ? cleaned.amount : Number(tx?.amount ?? 0),
  };
}

function mapDbDossier(
  row: DbDossierRow,
  tx: Pick<Transaction, "amount" | "recipient_account" | "recipient_phone" | "recipient_name" | "risk_score" | "final_risk"> | null,
  summaryOverride?: { summary: string; source: SummarySource }
): DossierResponse {
  const rawRecord: Record<string, unknown> =
    typeof row.entities === "object" && row.entities !== null
      ? (row.entities as Record<string, unknown>)
      : {};
  const rawEntities = rawRecord as StoredEntities;
  const entities = sanitizeEntities(rawRecord, tx);

  const evidence = Array.isArray(row.evidence)
    ? row.evidence.filter((x): x is string => typeof x === "string")
    : [];

  const scamType = row.scam_type?.trim() || "Khác";
  const riskScore = tx ? (tx.final_risk ?? tx.risk_score) : undefined;
  const cached = g.__dossierSummaryCache!.get(row.transaction_id);

  const summary =
    summaryOverride?.summary ||
    (typeof rawEntities._summary === "string" && rawEntities._summary.trim()) ||
    cached?.summary ||
    buildFallbackSummary(
      { amount: entities.amount, recipient_account: entities.account },
      scamType
    );

  const summarySource: SummarySource =
    summaryOverride?.source ||
    (rawEntities._summary_source === "ai" ? "ai" : rawEntities._summary_source === "template" ? "template" : undefined) ||
    cached?.source ||
    "template";

  return {
    id: row.id,
    transaction_id: row.transaction_id,
    ...(typeof riskScore === "number" ? { risk_score: riskScore } : {}),
    summary,
    summary_source: summarySource,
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
  const entities: DossierResponse["entities"] = {
    account: tx.recipient_account,
    ...(tx.recipient_phone ? { phone: tx.recipient_phone } : {}),
    ...(tx.recipient_name ? { name: tx.recipient_name } : {}),
    amount: tx.amount,
  };

  const templateSummary = buildFallbackSummary(tx, scamType);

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

    // 2. Thêm account/phone vào blacklist community trước khi tạo hồ sơ
    await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);

    // 3. Tạo hồ sơ ngay với summary mẫu cố định (lưu kèm _summary/_summary_source trong entities jsonb)
    g.__dossierSummaryCache!.set(tx.id, { summary: templateSummary, source: "template" });
    const storedEntities: StoredEntities = {
      ...entities,
      _summary: templateSummary,
      _summary_source: "template",
    };

    const { data: inserted, error: insErr } = await sb
      .from("dossiers")
      .insert({
        transaction_id: tx.id,
        scam_type: scamType,
        entities: storedEntities,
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
          return mapDbDossier(retryExisting as DbDossierRow, tx);
        }
      }
      throw new AppError(500, `Không thể lưu hồ sơ: ${insErr.message}`);
    }

    const created = mapDbDossier(inserted as DbDossierRow, tx, {
      summary: templateSummary,
      source: "template",
    });

    // 4. Nâng cấp summary bằng LLM chạy nền, không chặn phản hồi
    scheduleBackgroundSummaryUpgrade({
      dossierId: created.id!,
      tx,
      scamType,
      evidence,
      riskScore,
      baseEntities: entities,
    });

    return created;
  }

  // Fallback bộ nhớ tạm
  const existingMem = g.__dossierMem!.get(tx.id);
  if (existingMem) {
    await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);
    return existingMem;
  }

  await addCommunityBlacklist(tx.recipient_account, tx.recipient_phone, scamType);

  const dossier: DossierResponse = {
    id: crypto.randomUUID(),
    transaction_id: tx.id,
    ...(typeof riskScore === "number" ? { risk_score: riskScore } : {}),
    summary: templateSummary,
    summary_source: "template",
    entities,
    scam_type: scamType,
    evidence,
    blacklisted: true,
    created_at: new Date().toISOString(),
  };
  g.__dossierMem!.set(tx.id, dossier);

  scheduleBackgroundSummaryUpgrade({
    dossierId: dossier.id!,
    tx,
    scamType,
    evidence,
    riskScore,
    baseEntities: entities,
  });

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

  const mem = g.__dossierMem!.get(cleanId);
  if (!mem) return null;
  return {
    ...mem,
    entities: sanitizeEntities(mem.entities as unknown as Record<string, unknown>),
  };
}

type DossierCursor = {
  created_at: string;
  id: string;
};

type DbDossierTxJoin = {
  user_id?: string | null;
  recipient_account?: string | null;
  recipient_phone?: string | null;
  recipient_name?: string | null;
  amount?: number | string | null;
  risk_score?: number | null;
  final_risk?: number | null;
};

type DbDossierWithTxRow = DbDossierRow & {
  transactions?: DbDossierTxJoin | DbDossierTxJoin[] | null;
};

export function encodeDossierCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ created_at: createdAt, id }), "utf8").toString("base64url");
}

export function decodeDossierCursor(cursor: string): DossierCursor {
  const trimmed = cursor.trim();
  if (!trimmed || !/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    throw new AppError(400, "Tham số cursor không hợp lệ.");
  }

  let parsed: unknown;
  try {
    const jsonText = Buffer.from(trimmed, "base64url").toString("utf8");
    parsed = JSON.parse(jsonText);
  } catch {
    throw new AppError(400, "Tham số cursor không thể giải mã.");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new AppError(400, "Tham số cursor không đúng định dạng.");
  }

  const { created_at, id } = parsed as Record<string, unknown>;
  if (
    typeof created_at !== "string" ||
    !ISO_TS_RE.test(created_at) ||
    Number.isNaN(Date.parse(created_at)) ||
    typeof id !== "string" ||
    !UUID_RE.test(id)
  ) {
    throw new AppError(400, "Tham số cursor chứa giá trị không hợp lệ.");
  }

  return { created_at, id };
}

function toDossierListItem(mapped: DossierResponse): DossierListItem {
  return {
    id: mapped.id || "",
    transaction_id: mapped.transaction_id || "",
    entities: sanitizeEntities(mapped.entities as unknown as Record<string, unknown>),
    scam_type: mapped.scam_type,
    ...(typeof mapped.risk_score === "number" ? { risk_score: mapped.risk_score } : {}),
    blacklisted: true,
    ...(mapped.summary ? { summary: mapped.summary } : {}),
    ...(mapped.summary_source ? { summary_source: mapped.summary_source } : {}),
    evidence: mapped.evidence,
    created_at: mapped.created_at,
  };
}

export async function listDossiers(params: {
  guardianId?: string;
  userId?: string;
  authUserId?: string;
  protectedAuthUserIds?: string[];
  limit?: number;
  cursor?: string;
}): Promise<DossierListResponse> {
  const guardianId = params.guardianId?.trim() || "";
  const userId = params.userId?.trim() || "";
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 50);
  const parsedCursor = params.cursor ? decodeDossierCursor(params.cursor) : null;

  if (sb) {
    let targetUserIds: string[] = [];
    let targetAuthUserIds: string[] = [];

    if (params.protectedAuthUserIds) {
      targetAuthUserIds = params.protectedAuthUserIds;
    } else if (params.authUserId) {
      targetAuthUserIds = [params.authUserId];
    } else if (guardianId) {
      const { data: links, error: linkErr } = await sb
        .from("guardian_links")
        .select("protected_user")
        .eq("guardian_user", guardianId);

      if (linkErr) {
        console.error("[dossier.listDossiers] guardian_links error:", linkErr);
        throw new AppError(502, "Không thể truy vấn dữ liệu giám hộ từ cơ sở dữ liệu.");
      }

      targetUserIds = (links ?? [])
        .map((r: { protected_user: string }) => r.protected_user)
        .filter((u): u is string => Boolean(u));

      if (targetUserIds.length === 0) {
        return { items: [], next_cursor: null, has_more: false };
      }
    } else if (userId) {
      targetUserIds = [userId];
    }

    let query = sb
      .from("dossiers")
      .select(
        "id, transaction_id, scam_type, entities, evidence, created_at, transactions!inner(user_id, recipient_account, recipient_phone, recipient_name, amount, risk_score, final_risk)"
      )
      .in(targetAuthUserIds.length ? "transactions.auth_user_id" : "transactions.user_id", targetAuthUserIds.length ? targetAuthUserIds : targetUserIds)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);

    if (parsedCursor) {
      query = query.or(
        `created_at.lt.${parsedCursor.created_at},and(created_at.eq.${parsedCursor.created_at},id.lt.${parsedCursor.id})`
      );
    }

    const { data: rows, error: dosErr } = await query;
    if (dosErr) {
      console.error("[dossier.listDossiers] dossiers query error:", dosErr);
      throw new AppError(502, "Không thể truy vấn danh sách hồ sơ từ cơ sở dữ liệu.");
    }

    const allRows = (rows ?? []) as DbDossierWithTxRow[];
    const hasMore = allRows.length > limit;
    const pageRows = hasMore ? allRows.slice(0, limit) : allRows;

    const items = pageRows.map((row) => {
      const txJoin = Array.isArray(row.transactions) ? row.transactions[0] : row.transactions;
      const mapped = mapDbDossier(
        row,
        txJoin
          ? {
              amount: Number(txJoin.amount ?? 0),
              recipient_account: txJoin.recipient_account ?? "",
              ...(txJoin.recipient_phone ? { recipient_phone: txJoin.recipient_phone } : {}),
              ...(txJoin.recipient_name ? { recipient_name: txJoin.recipient_name } : {}),
              ...(typeof txJoin.risk_score === "number" ? { risk_score: txJoin.risk_score } : {}),
              ...(typeof txJoin.final_risk === "number" ? { final_risk: txJoin.final_risk } : {}),
            }
          : null
      );
      return toDossierListItem(mapped);
    });

    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor = hasMore && lastRow ? encodeDossierCursor(lastRow.created_at, lastRow.id) : null;

    return { items, next_cursor: nextCursor, has_more: hasMore };
  }

  // Fallback bộ nhớ tạm khi không có Supabase
  const targetUserIds = guardianId
    ? guardianId === "guardian_a"
      ? ["user_a"]
      : []
    : userId
      ? [userId]
      : [];

  if (targetUserIds.length === 0) {
    return { items: [], next_cursor: null, has_more: false };
  }

  const matched: DossierResponse[] = [];
  for (const d of g.__dossierMem!.values()) {
    if (!d.transaction_id) continue;
    const tx = await getTransaction(d.transaction_id).catch(() => null);
    if (tx && targetUserIds.includes(tx.user_id)) {
      matched.push(d);
    }
  }

  matched.sort((a, b) => b.created_at.localeCompare(a.created_at) || (b.id || "").localeCompare(a.id || ""));

  const filtered = parsedCursor
    ? matched.filter(
        (d) =>
          d.created_at < parsedCursor.created_at ||
          (d.created_at === parsedCursor.created_at && (d.id || "") < parsedCursor.id)
      )
    : matched;

  const hasMore = filtered.length > limit;
  const page = hasMore ? filtered.slice(0, limit) : filtered;
  const items = page.map(toDossierListItem);
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeDossierCursor(last.created_at, last.id) : null;

  return { items, next_cursor: nextCursor, has_more: hasMore };
}
