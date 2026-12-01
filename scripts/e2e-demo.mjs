#!/usr/bin/env node
/**
 * E2E test toàn luồng Guardian AI (Khối 2 + Khối 3 + Khối 4).
 * Chạy toàn bộ luồng 2 lần liên tiếp để đảm bảo tính lặp lại (idempotent).
 * Chạy: node --env-file=.env.local scripts/e2e-demo.mjs
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const RESET_KEY = (process.env.RESET_KEY || process.env.RESET_SECRET_KEY || "").trim();

const results = [];

function record(runLabel, name, ok, detail = "") {
  results.push({ run: runLabel, name, status: ok ? "PASS" : "FAIL", detail });
}

async function req(path, options = {}) {
  const started = Date.now();
  const res = await fetch(`${BASE_URL}${path}`, options);
  const ms = Date.now() - started;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, ms };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runStep(runLabel, name, fn) {
  try {
    const detail = await fn();
    record(runLabel, name, true, detail || "");
  } catch (err) {
    record(runLabel, name, false, err instanceof Error ? err.message : String(err));
  }
}

async function runFullFlow(runNum) {
  const tag = `Lần ${runNum}`;
  let tx1Id = "";
  let tx2Id = "";
  let txCommunityId = "";
  let dossierId = "";

  // 1. Reset demo 2 lần liên tiếp
  await runStep(tag, "1a. POST /api/reset-demo (lần 1)", async () => {
    const r = await req("/api/reset-demo", {
      method: "POST",
      headers: { "x-reset-key": RESET_KEY },
    });
    assert(r.status === 200 && r.json?.ok === true, `HTTP ${r.status}`);
    return `mode=${r.json.mode}, wallets=${r.json.reset?.wallets}`;
  });

  await runStep(tag, "1b. POST /api/reset-demo (lần 2 - idempotent)", async () => {
    const r = await req("/api/reset-demo", {
      method: "POST",
      headers: { "x-reset-key": RESET_KEY },
    });
    assert(r.status === 200 && r.json?.ok === true, `HTTP ${r.status}`);
    return `mode=${r.json.mode}`;
  });

  // 2. user_a tạo giao dịch 18tr tới STK 1234567890 -> pending
  await runStep(tag, "2. POST /api/transactions (18tr STK 1234567890 -> pending)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "1234567890",
        recipient_phone: "0909888777",
        recipient_name: "NGUYEN VAN X",
        amount: 18_000_000,
        note: "E2E Khoi 4",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "pending", `status=${r.json?.transaction?.status}`);
    assert(r.json?.screen?.verdict === "review", `verdict=${r.json?.screen?.verdict}`);
    txCommunityId = r.json.transaction.id;
    return `id=${txCommunityId}`;
  });

  // 3. Analyze với text kịch bản scam kèm transaction_id (nếu AI lỗi, fallback sang sample_id SCAM-01)
  await runStep(tag, "3. POST /api/analyze (text scam + transaction_id)", async () => {
    const scamText =
      "Tôi là cán bộ công an điều tra. Tài khoản của bác đang liên quan đường dây rửa tiền, phải chuyển tiền ngay để xác minh và tuyệt đối không được nói với ai.";
    let r = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId, text: scamText }),
    });
    let usedFallback = false;
    if (r.status !== 200) {
      usedFallback = true;
      r = await req("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transaction_id: txCommunityId, sample_id: "SCAM-01" }),
      });
    }
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(typeof r.json?.risk_score === "number", "Thiếu risk_score");
    return `risk=${r.json.risk_score}, scam_type="${r.json.scam_type}", fallback=${usedFallback || Boolean(r.json.fallback)} (${r.ms}ms)`;
  });

  // 4. guardian/pending thấy giao dịch
  await runStep(tag, "4. GET /api/guardian/pending (thấy giao dịch)", async () => {
    const r = await req("/api/guardian/pending?guardian_id=guardian_a&status=pending");
    assert(r.status === 200, `HTTP ${r.status}`);
    const ids = (r.json?.items ?? []).map((x) => x.id);
    assert(ids.includes(txCommunityId), "Không thấy giao dịch vừa tạo trong pending");
    return `count=${r.json.items.length}`;
  });

  // 5. decision block -> có dossier, status blocked
  await runStep(tag, "5. POST decision block (tạo dossier + blacklist community)", async () => {
    const r = await req(`/api/transactions/${txCommunityId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}`);
    assert(Boolean(r.json?.dossier?.id), "Thiếu dossier.id");
    assert(r.json?.dossier?.blacklisted === true, "blacklisted != true");
    assert(r.json?.dossier?.entities?.account === "1234567890", "entities.account sai");
    dossierId = r.json.dossier.id;
    return `dossier_id=${dossierId}, scam_type="${r.json.dossier.scam_type}" (${r.ms}ms)`;
  });

  // 6. GET /api/dossier?transaction_id=... đúng dữ liệu
  await runStep(tag, "6. GET /api/dossier (đúng dữ liệu đã lưu)", async () => {
    const r = await req(`/api/dossier?transaction_id=${txCommunityId}`);
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.id === dossierId, `id=${r.json?.id} != ${dossierId}`);
    assert(r.json?.entities?.account === "1234567890", "entities.account sai");
    assert(r.json?.blacklisted === true, "blacklisted != true");
    return `id=${r.json.id}, summary_len=${r.json.summary?.length ?? 0}`;
  });

  // 7. POST /api/dossier lần hai trả lại cùng hồ sơ (idempotent), và sai input -> 400
  await runStep(tag, "7. POST /api/dossier (idempotent + validate 400)", async () => {
    const r = await req("/api/dossier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId }),
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.id === dossierId, `Không idempotent: ${r.json?.id} != ${dossierId}`);

    const r400 = await req("/api/dossier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: "1234567890", amount: 1000 }),
    });
    assert(r400.status === 400, `Body kiểu cũ phải trả 400, nhận ${r400.status}`);
    return `same_id=${r.json.id}, old_body=400`;
  });

  // 8. user_b tạo giao dịch tới CÙNG STK 1234567890 -> block ngay, BLACKLIST_ACCOUNT, community, phản hồi nhanh (không AI)
  await runStep(tag, "8. Miễn dịch cộng đồng: user_b chuyển cùng STK -> block ngay", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_b",
        recipient_account: "1234567890",
        amount: 2_000_000,
        note: "E2E immunity",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}`);
    assert(r.json?.screen?.verdict === "block", `verdict=${r.json?.screen?.verdict}`);
    assert(r.json?.screen?.rule_hits?.includes("BLACKLIST_ACCOUNT"), `rule_hits=${JSON.stringify(r.json?.screen?.rule_hits)}`);
    assert(r.json?.screen?.blacklist_source === "community", `source=${r.json?.screen?.blacklist_source}`);
    assert(r.ms < 3000, `Phản hồi quá chậm (${r.ms}ms)`);
    return `verdict=block, source=community, ${r.ms}ms`;
  });

  // 9. Kiểm tra Khối 2 & 3: giao dịch allow trừ tiền + guardian allow/409/403
  await runStep(tag, "9. Allow trừ số dư & guard 403/409", async () => {
    const rAllow = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "0011223344",
        amount: 500_000,
        hour: 14,
      }),
    });
    assert(rAllow.status === 201 && rAllow.json?.transaction?.status === "completed", "allow tx failed");
    tx1Id = rAllow.json.transaction.id;

    const rPending2 = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "1234567899",
        amount: 17_000_000,
        hour: 14,
      }),
    });
    assert(rPending2.status === 201 && rPending2.json?.transaction?.status === "pending", "pending2 failed");
    tx2Id = rPending2.json.transaction.id;

    const r403 = await req(`/api/transactions/${tx2Id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "user_b", decision: "allow" }),
    });
    assert(r403.status === 403, `Kỳ vọng 403, nhận ${r403.status}`);

    const rDec = await req(`/api/transactions/${tx2Id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "allow" }),
    });
    assert(rDec.status === 200 && rDec.json?.transaction?.status === "completed", "decision allow failed");

    const r409 = await req(`/api/transactions/${tx2Id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
    });
    assert(r409.status === 409, `Kỳ vọng 409, nhận ${r409.status}`);
    return `tx1=${tx1Id.slice(0, 8)}, tx2=${tx2Id.slice(0, 8)}, 403/409=OK`;
  });

  // 10. Reset-demo xong thì STK 1234567890 lại thành review (blacklist community đã xóa)
  await runStep(tag, "10. Sau reset-demo, STK 1234567890 trở lại review", async () => {
    const rReset = await req("/api/reset-demo", {
      method: "POST",
      headers: { "x-reset-key": RESET_KEY },
    });
    assert(rReset.status === 200 && rReset.json?.ok === true, "reset failed");

    const rScreen = await req("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_b",
        recipient_account: "1234567890",
        amount: 13_000_000,
        hour: 14,
      }),
    });
    assert(rScreen.status === 200, `screen HTTP ${rScreen.status}`);
    assert(rScreen.json?.verdict === "review", `verdict=${rScreen.json?.verdict}, kỳ vọng review`);
    return `verdict=review, hits=${JSON.stringify(rScreen.json.rule_hits)}`;
  });
}

async function main() {
  if (!RESET_KEY) {
    console.error("Thiếu biến môi trường RESET_KEY (hoặc RESET_SECRET_KEY).");
    process.exit(1);
  }

  await runFullFlow(1);
  await runFullFlow(2);

  console.log("\n=== KẾT QUẢ E2E TOÀN LUỒNG (2 LẦN LIÊN TIẾP) ===");
  console.table(results);

  const failed = results.filter((r) => r.status === "FAIL");
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Lỗi E2E:", err);
  process.exit(1);
});
