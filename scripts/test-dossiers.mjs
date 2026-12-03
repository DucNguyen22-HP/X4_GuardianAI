#!/usr/bin/env node
/**
 * Kiểm thử GET /api/dossiers (phân trang cursor, quyền truy cập, validate input, làm sạch entities).
 * Chạy: node --env-file=.env.local scripts/test-dossiers.mjs
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const RESET_KEY = (process.env.RESET_KEY || process.env.RESET_SECRET_KEY || "").trim();

const results = [];

function record(name, ok, detail = "") {
  results.push({ name, status: ok ? "PASS" : "FAIL", detail });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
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
  return { status: res.status, json, ms, rawText: text };
}

async function runStep(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${name}: ${msg}`);
    record(name, false, msg);
  }
}

async function resetDemo() {
  const r = await req("/api/reset-demo", {
    method: "POST",
    headers: { "x-reset-key": RESET_KEY },
  });
  assert(r.status === 200 && r.json?.ok === true, `reset-demo HTTP ${r.status}`);
  return r.json;
}

async function main() {
  console.log(`=== Test GET /api/dossiers (${BASE_URL}) ===\n`);

  const createdDossiers = [];

  await runStep("1. POST /api/reset-demo", async () => {
    const res = await resetDemo();
    return `mode=${res.mode}`;
  });

  await runStep("2. Tạo 5 hồ sơ thật (user_a pending -> decision block)", async () => {
    const accounts = ["9900112201", "9900112202", "9900112203", "9900112204", "9900112205"];
    for (let i = 0; i < accounts.length; i++) {
      const txRes = await req("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: "user_a",
          recipient_account: accounts[i],
          recipient_phone: `091200000${i + 1}`,
          recipient_name: `NGHI CAN ${i + 1}`,
          amount: 18_000_000,
          note: `Test dossier ${i + 1}`,
          hour: 14,
        }),
      });
      assert(txRes.status === 201, `create tx[${i}] HTTP ${txRes.status}`);
      assert(txRes.json?.transaction?.status === "pending", `tx[${i}] status=${txRes.json?.transaction?.status}`);
      const txId = txRes.json.transaction.id;

      const decRes = await req(`/api/transactions/${txId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
      });
      assert(decRes.status === 200, `decision[${i}] HTTP ${decRes.status}`);
      assert(decRes.json?.dossier?.id, `decision[${i}] thiếu dossier.id`);
      createdDossiers.push(decRes.json.dossier);
      await new Promise((r) => setTimeout(r, 30));
    }
    return `created=${createdDossiers.length}`;
  });

  let sampleDossier = null;

  await runStep("3. Phân trang limit=2 đủ 3 trang (user_id=user_a)", async () => {
    const allItems = [];
    let cursor = null;
    const expectedSizes = [2, 2, 1];
    const expectedHasMore = [true, true, false];

    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({ user_id: "user_a", limit: "2" });
      if (cursor) qs.set("cursor", cursor);
      const r = await req(`/api/dossiers?${qs.toString()}`);
      assert(r.status === 200, `page ${page + 1} HTTP ${r.status}: ${r.rawText}`);
      const items = r.json?.items;
      assert(Array.isArray(items), `page ${page + 1} items không phải mảng`);
      assert(
        items.length === expectedSizes[page],
        `page ${page + 1} length=${items.length}, kỳ vọng ${expectedSizes[page]}`
      );
      assert(
        r.json?.has_more === expectedHasMore[page],
        `page ${page + 1} has_more=${r.json?.has_more}, kỳ vọng ${expectedHasMore[page]}`
      );
      if (page < 2) {
        assert(typeof r.json?.next_cursor === "string" && r.json.next_cursor.length > 0, `page ${page + 1} thiếu next_cursor`);
      } else {
        assert(r.json?.next_cursor === null, `page 3 next_cursor phải là null, nhận ${r.json?.next_cursor}`);
      }
      cursor = r.json.next_cursor;
      allItems.push(...items);
    }

    const ids = allItems.map((x) => x.id);
    const uniqueIds = new Set(ids);
    assert(uniqueIds.size === 5, `Số id duy nhất=${uniqueIds.size}, kỳ vọng 5`);

    const createdIdsNewestFirst = [...createdDossiers].reverse().map((d) => d.id);
    assert(
      JSON.stringify(ids) === JSON.stringify(createdIdsNewestFirst),
      `Thứ tự không khớp mới nhất trước`
    );

    sampleDossier = allItems[0];
    return `pages=3, total=${allItems.length}, newest=${allItems[0].entities.account}`;
  });

  await runStep("4. guardian_id=guardian_a thấy đủ 5 hồ sơ", async () => {
    const r = await req("/api/dossiers?guardian_id=guardian_a");
    assert(r.status === 200, `HTTP ${r.status}`);
    assert(Array.isArray(r.json?.items) && r.json.items.length === 5, `length=${r.json?.items?.length}`);
    assert(r.json?.has_more === false && r.json?.next_cursor === null, "has_more/next_cursor sai");
    return `count=${r.json.items.length}`;
  });

  await runStep("5. guardian_id lạ & user_id=user_b trả danh sách rỗng", async () => {
    const r1 = await req("/api/dossiers?guardian_id=guardian_unknown_999");
    assert(r1.status === 200, `guardian lạ HTTP ${r1.status}`);
    assert(
      Array.isArray(r1.json?.items) && r1.json.items.length === 0 && r1.json?.next_cursor === null && r1.json?.has_more === false,
      `guardian lạ phản hồi sai: ${r1.rawText}`
    );

    const r2 = await req("/api/dossiers?user_id=user_b");
    assert(r2.status === 200, `user_b HTTP ${r2.status}`);
    assert(
      Array.isArray(r2.json?.items) && r2.json.items.length === 0 && r2.json?.next_cursor === null && r2.json?.has_more === false,
      `user_b phản hồi sai: ${r2.rawText}`
    );
    return "empty_ok";
  });

  await runStep("6. Kiểm tra validate 400 (thiếu/trùng param, cursor sai, limit sai) & limit=999", async () => {
    const rMissing = await req("/api/dossiers");
    assert(rMissing.status === 400, `thiếu param -> ${rMissing.status}`);

    const rBoth = await req("/api/dossiers?guardian_id=guardian_a&user_id=user_a");
    assert(rBoth.status === 400, `cả hai param -> ${rBoth.status}`);

    const rBadCursor1 = await req("/api/dossiers?user_id=user_a&cursor=not_valid_cursor!");
    assert(rBadCursor1.status === 400, `cursor ký tự lạ -> ${rBadCursor1.status}`);

    const badJsonCursor = Buffer.from('{"created_at":"bad","id":"123"}', "utf8").toString("base64url");
    const rBadCursor2 = await req(`/api/dossiers?user_id=user_a&cursor=${badJsonCursor}`);
    assert(rBadCursor2.status === 400, `cursor JSON sai -> ${rBadCursor2.status}`);

    const rLimit0 = await req("/api/dossiers?user_id=user_a&limit=0");
    assert(rLimit0.status === 400, `limit=0 -> ${rLimit0.status}`);

    const rLimitAbc = await req("/api/dossiers?user_id=user_a&limit=abc");
    assert(rLimitAbc.status === 400, `limit=abc -> ${rLimitAbc.status}`);

    const rLimit999 = await req("/api/dossiers?user_id=user_a&limit=999");
    assert(rLimit999.status === 200, `limit=999 -> ${rLimit999.status}`);
    assert(rLimit999.json?.items?.length === 5, `limit=999 length=${rLimit999.json?.items?.length}`);
    return "all_400_and_clamp_ok";
  });

  await runStep("7. entities không có khóa '_' & khớp GET /api/dossier?transaction_id=...", async () => {
    assert(sampleDossier, "Thiếu sampleDossier từ bước 3");
    const listCheck = await req("/api/dossiers?user_id=user_a");
    assert(listCheck.status === 200, `HTTP ${listCheck.status}`);
    for (const item of listCheck.json.items) {
      const entityKeys = Object.keys(item.entities || {});
      assert(entityKeys.every((k) => !k.startsWith("_")), `entities chứa khóa _: ${entityKeys.join(",")}`);
      assert(!("user_id" in item) && !("transcript" in item), "Item lộ user_id hoặc transcript");
      assert(item.blacklisted === true, "blacklisted phải là true");
    }

    const singleRes = await req(`/api/dossier?transaction_id=${sampleDossier.transaction_id}`);
    assert(singleRes.status === 200, `GET /api/dossier HTTP ${singleRes.status}`);
    const singleKeys = Object.keys(singleRes.json?.entities || {});
    assert(singleKeys.every((k) => !k.startsWith("_")), `GET /api/dossier entities chứa khóa _: ${singleKeys.join(",")}`);

    assert(singleRes.json.id === sampleDossier.id, "id không khớp");
    assert(singleRes.json.transaction_id === sampleDossier.transaction_id, "transaction_id không khớp");
    assert(singleRes.json.scam_type === sampleDossier.scam_type, "scam_type không khớp");
    assert(singleRes.json.blacklisted === sampleDossier.blacklisted, "blacklisted không khớp");
    assert(singleRes.json.created_at === sampleDossier.created_at, "created_at không khớp");
    assert(
      JSON.stringify(singleRes.json.entities) === JSON.stringify(sampleDossier.entities),
      `entities không khớp: ${JSON.stringify(singleRes.json.entities)} vs ${JSON.stringify(sampleDossier.entities)}`
    );
    return `matched_id=${sampleDossier.id}`;
  });

  await runStep("8. Reset demo xong danh sách rỗng", async () => {
    await resetDemo();
    const r = await req("/api/dossiers?guardian_id=guardian_a");
    assert(r.status === 200, `HTTP ${r.status}`);
    assert(Array.isArray(r.json?.items) && r.json.items.length === 0, `Còn ${r.json?.items?.length} hồ sơ sau reset`);
    assert(r.json?.next_cursor === null && r.json?.has_more === false, "next_cursor/has_more sau reset sai");
    return "empty_after_reset";
  });

  console.log("\n=== KẾT QUẢ KIỂM THỬ GET /api/dossiers ===");
  const pad = (s, w) => String(s).padEnd(w);
  console.log(`${pad("TRẠNG THÁI", 12)} | ${pad("BƯỚC", 60)} | CHI TIẾT`);
  console.log("-".repeat(100));
  for (const r of results) {
    console.log(`${pad(r.status, 12)} | ${pad(r.name, 60)} | ${r.detail}`);
  }

  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`\nTổng: ${results.length - failed}/${results.length} PASS, ${failed} FAIL.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("[FATAL]", err);
  process.exit(1);
});
