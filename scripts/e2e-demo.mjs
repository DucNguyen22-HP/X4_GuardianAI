#!/usr/bin/env node
/**
 * E2E smoke test cho Guardian AI (Khối 2).
 * Chạy: node scripts/e2e-demo.mjs
 * Biến môi trường:
 *   BASE_URL  (mặc định http://localhost:3000)
 *   RESET_KEY (hoặc RESET_SECRET_KEY) dùng cho POST /api/reset-demo
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const RESET_KEY = (process.env.RESET_KEY || process.env.RESET_SECRET_KEY || "").trim();

const results = [];

function record(name, ok, detail = "") {
  results.push({ name, status: ok ? "PASS" : "FAIL", detail });
}

async function req(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runStep(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || "");
  } catch (err) {
    record(name, false, err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  if (!RESET_KEY) {
    console.error("Thiếu biến môi trường RESET_KEY (hoặc RESET_SECRET_KEY).");
    process.exit(1);
  }

  let pendingTxId = "";
  let completedTxId = "";
  let blockedTxId = "";

  // 1. Reset demo lần 1 & lần 2 (kiểm tra chạy lặp)
  await runStep("1a. POST /api/reset-demo (lần 1)", async () => {
    const r = await req("/api/reset-demo", {
      method: "POST",
      headers: { "x-reset-key": RESET_KEY },
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.ok === true, "ok !== true");
    return `mode=${r.json.mode}, wallets=${r.json.reset?.wallets}`;
  });

  await runStep("1b. POST /api/reset-demo (lần 2 - idempotent)", async () => {
    const r = await req("/api/reset-demo", {
      method: "POST",
      headers: { "x-reset-key": RESET_KEY },
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.ok === true, "ok !== true");
    return `mode=${r.json.mode}`;
  });

  // 2. Tạo giao dịch nghi ngờ 18.000.000 tới STK lạ 1234567890 -> pending
  await runStep("2. POST /api/transactions (18tr STK lạ -> pending)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "1234567890",
        recipient_name: "NGUYEN VAN X",
        amount: 18_000_000,
        note: "E2E pending",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "pending", `status=${r.json?.transaction?.status}`);
    assert(r.json?.screen?.verdict === "review", `verdict=${r.json?.screen?.verdict}`);
    pendingTxId = r.json.transaction.id;
    return `id=${pendingTxId}, verdict=review`;
  });

  // 3. Tạo giao dịch an toàn 500.000 tới STK quen 0011223344 -> completed, số dư giảm còn 19.500.000
  await runStep("3. POST /api/transactions (500k STK quen -> completed)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "0011223344",
        recipient_name: "TRAN THI HOA",
        amount: 500_000,
        note: "E2E allow",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "completed", `status=${r.json?.transaction?.status}`);
    assert(r.json?.screen?.verdict === "allow", `verdict=${r.json?.screen?.verdict}`);
    completedTxId = r.json.transaction.id;

    const w = await req("/api/wallet?user_id=user_a");
    assert(w.status === 200, `wallet HTTP ${w.status}`);
    assert(w.json?.balance === 19_500_000, `balance=${w.json?.balance}, kỳ vọng 19500000`);
    return `id=${completedTxId}, balance=${w.json.balance}`;
  });

  // 4. Tạo giao dịch tới STK blacklist seed 9704000011112222 -> blocked
  await runStep("4. POST /api/transactions (STK blacklist seed -> blocked)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "9704000011112222",
        amount: 1_000_000,
        note: "E2E blacklist",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}`);
    assert(r.json?.screen?.verdict === "block", `verdict=${r.json?.screen?.verdict}`);
    blockedTxId = r.json.transaction.id;
    return `id=${blockedTxId}, verdict=block`;
  });

  // 5. Tạo giao dịch vượt số dư -> 400
  await runStep("5. POST /api/transactions (quá số dư -> 400)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "0011223344",
        amount: 99_000_000,
        hour: 14,
      }),
    });
    assert(r.status === 400, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(typeof r.json?.error === "string" && r.json.error.length > 0, "Thiếu thông báo error");
    return `error="${r.json.error}"`;
  });

  // 6. GET /api/transactions/[id] & GET /api/wallet
  await runStep("6a. GET /api/transactions/[id] (tồn tại & 404)", async () => {
    assert(pendingTxId, "Không có pendingTxId để kiểm tra");
    const r = await req(`/api/transactions/${pendingTxId}`);
    assert(r.status === 200, `HTTP ${r.status}`);
    assert(r.json?.id === pendingTxId, "id không khớp");

    const r404 = await req("/api/transactions/not-found-id");
    assert(r404.status === 404, `Kỳ vọng 404, nhận ${r404.status}`);
    return `id=${r.json.id}, 404=OK`;
  });

  await runStep("6b. GET /api/wallet?user_id=user_a (recent <= 10)", async () => {
    const w = await req("/api/wallet?user_id=user_a");
    assert(w.status === 200, `HTTP ${w.status}`);
    assert(w.json?.user_id === "user_a", "user_id sai");
    assert(w.json?.balance === 19_500_000, `balance=${w.json?.balance}`);
    assert(Array.isArray(w.json?.recent) && w.json.recent.length >= 4 && w.json.recent.length <= 10, `recent.length=${w.json?.recent?.length}`);
    return `balance=${w.json.balance}, recent=${w.json.recent.length}`;
  });

  // ===== KHỐI 3: GUARDIAN PENDING & DECISION =====
  let pendingTx2Id = "";

  // 7. Tạo giao dịch pending thứ 2 cho user_a (17tr tới STK lạ 1234567891)
  await runStep("7. POST /api/transactions (tạo pending thứ 2: 17tr)", async () => {
    const r = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "1234567891",
        recipient_name: "TRAN VAN Y",
        amount: 17_000_000,
        note: "E2E pending 2",
        hour: 14,
      }),
    });
    assert(r.status === 201, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "pending", `status=${r.json?.transaction?.status}`);
    pendingTx2Id = r.json.transaction.id;
    return `id=${pendingTx2Id}`;
  });

  // 8. GET /api/guardian/pending thấy cả 2 pending; guardian_id lạ trả []
  await runStep("8a. GET /api/guardian/pending (thấy cả 2 pending)", async () => {
    const r = await req("/api/guardian/pending?guardian_id=guardian_a&status=pending");
    assert(r.status === 200, `HTTP ${r.status}`);
    const ids = (r.json?.items ?? []).map((x) => x.id);
    assert(ids.includes(pendingTxId) && ids.includes(pendingTx2Id), `ids=${JSON.stringify(ids)}`);
    assert(Boolean(r.json.items[0]?.user_display_name), "Thiếu user_display_name");
    return `count=${r.json.items.length}, user_display_name="${r.json.items[0].user_display_name}"`;
  });

  await runStep("8b. GET /api/guardian/pending (guardian_id lạ -> [])", async () => {
    const r = await req("/api/guardian/pending?guardian_id=guardian_unknown");
    assert(r.status === 200, `HTTP ${r.status}`);
    assert(Array.isArray(r.json?.items) && r.json.items.length === 0, `items=${JSON.stringify(r.json?.items)}`);
    return "items=[]";
  });

  // 9. Decision với guardian sai -> 403
  await runStep("9. POST decision (guardian sai -> 403)", async () => {
    const r = await req(`/api/transactions/${pendingTxId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "user_b", decision: "allow" }),
    });
    assert(r.status === 403, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    return `error="${r.json?.error}"`;
  });

  // 10. Decision allow cho giao dịch 1 -> completed & số dư giảm đúng (19.500.000 - 18.000.000 = 1.500.000)
  await runStep("10. POST decision allow (tx1 -> completed, số dư giảm)", async () => {
    const r = await req(`/api/transactions/${pendingTxId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "allow" }),
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "completed", `status=${r.json?.transaction?.status}`);
    assert(r.json?.transaction?.guardian_decision === "allow", "guardian_decision != allow");

    const w = await req("/api/wallet?user_id=user_a");
    assert(w.status === 200 && w.json?.balance === 1_500_000, `balance=${w.json?.balance}, kỳ vọng 1500000`);
    return `status=completed, balance=${w.json.balance}`;
  });

  // 11. Decision block cho giao dịch 2 -> blocked
  await runStep("11. POST decision block (tx2 -> blocked)", async () => {
    const r = await req(`/api/transactions/${pendingTx2Id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
    });
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}`);
    assert(r.json?.transaction?.guardian_decision === "block", "guardian_decision != block");
    return "status=blocked";
  });

  // 12. Decision lần 2 trên tx1 (completed) & trên tx2 (blocked) -> đều 409
  await runStep("12a. POST decision lần 2 trên tx1 (completed -> 409)", async () => {
    const r = await req(`/api/transactions/${pendingTxId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
    });
    assert(r.status === 409, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    return `error="${r.json?.error}"`;
  });

  await runStep("12b. POST decision trên tx2 (blocked -> 409)", async () => {
    const r = await req(`/api/transactions/${pendingTx2Id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "allow" }),
    });
    assert(r.status === 409, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    return `error="${r.json?.error}"`;
  });

  // 13. GET /api/guardian/pending?status=all thấy cả hai
  await runStep("13. GET /api/guardian/pending?status=all (thấy cả 2)", async () => {
    const r = await req("/api/guardian/pending?guardian_id=guardian_a&status=all");
    assert(r.status === 200, `HTTP ${r.status}`);
    const ids = (r.json?.items ?? []).map((x) => x.id);
    assert(ids.includes(pendingTxId) && ids.includes(pendingTx2Id), `ids=${JSON.stringify(ids)}`);
    return `total_items=${r.json.items.length}`;
  });

  console.log("\n=== KẾT QUẢ E2E GUARDIAN AI ===");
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
