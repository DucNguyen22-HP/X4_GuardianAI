#!/usr/bin/env node
/**
 * E2E test toàn luồng Guardian AI (Khối 2 + Khối 3 + Khối 4).
 * Chạy toàn bộ luồng 2 lần liên tiếp để đảm bảo tính lặp lại (idempotent).
 * Chạy: node --env-file=.env.local scripts/e2e-demo.mjs
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(BASE_URL);
const RESET_KEY = (process.env.RESET_KEY || process.env.RESET_SECRET_KEY || "").trim();
const EXPECT_FALLBACK = process.env.EXPECT_FALLBACK === "1";
const EXPECT_SCENARIO_MATCH_OFF = process.env.EXPECT_SCENARIO_MATCH_OFF === "1";
const SINGLE_RUN = process.env.E2E_SINGLE_RUN === "1";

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
  return { status: res.status, json, ms, rawText: text };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function formatResp(r) {
  const body = (r?.rawText ?? JSON.stringify(r?.json ?? "")).slice(0, 300);
  return `HTTP ${r?.status} ${body}`;
}

async function runStep(runLabel, name, fn) {
  try {
    const detail = await fn();
    record(runLabel, name, true, detail || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${runLabel} - ${name}: ${msg}`);
    record(runLabel, name, false, msg);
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

  // 3b. POST /api/verify (3 vòng, chống bấm 2 lần, uncertain answer, GET tx, idempotent done, 404/400)
  await runStep(tag, "3b. POST /api/verify (3 vòng + chống bấm 2 lần + GET tx + 404)", async () => {
    const v1 = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId }),
    });
    assert(v1.status === 200, `v1 ${formatResp(v1)}`);
    assert(v1.json?.done === false, `v1 done=${v1.json?.done}, ${formatResp(v1)}`);
    assert(typeof v1.json?.next_question === "string" && v1.json.next_question.length > 0, `v1 thiếu next_question, ${formatResp(v1)}`);
    assert(v1.json?.round === 1 && v1.json?.max_rounds === 3, `v1 round=${v1.json?.round}, ${formatResp(v1)}`);

    const v1Dup = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId }),
    });
    assert(v1Dup.status === 200, `v1Dup HTTP ${v1Dup.status}`);
    assert(v1Dup.json?.next_question === v1.json.next_question, "Chống bấm 2 lần không trả cùng câu hỏi");

    const answers = [
      "Có, họ dặn tuyệt đối không được nói với con cái.",
      "tôi không chắc",
      "Chưa, tôi chưa tự gọi lại số chính thức nào cả.",
    ];

    let lastRes = v1.json;
    let sawFallback = Boolean(v1.json.fallback);
    for (let i = 0; i < answers.length; i++) {
      const rAns = await req("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transaction_id: txCommunityId, answer: answers[i] }),
      });
      assert(rAns.status === 200, `round ${i + 1} HTTP ${rAns.status}: ${JSON.stringify(rAns.json)}`);
      if (rAns.json?.fallback) sawFallback = true;
      lastRes = rAns.json;
      if (lastRes.done) break;
    }

    assert(lastRes?.done === true, `Sau 3 vòng phải done=true, nhận ${JSON.stringify(lastRes)}`);
    assert(typeof lastRes?.final_risk === "number" && lastRes.final_risk >= 0 && lastRes.final_risk <= 100, `final_risk=${lastRes?.final_risk}`);
    if (EXPECT_FALLBACK) {
      assert(sawFallback === true, "Kỳ vọng nhánh fallback=true nhưng không kích hoạt");
    }

    const rTx = await req(`/api/transactions/${txCommunityId}`);
    assert(rTx.status === 200, `GET tx HTTP ${rTx.status}`);
    assert(rTx.json?.status === "pending", `AI không được đổi status, nhận ${rTx.json?.status}`);
    assert(Array.isArray(rTx.json?.qa_history) && rTx.json.qa_history.length === 3, `qa_history.length=${rTx.json?.qa_history?.length}, kỳ vọng 3`);
    assert(rTx.json.qa_history.every((x) => x.q && x.a !== null), "qa_history có cặp chưa trả lời");
    assert(typeof rTx.json?.final_risk === "number", "GET tx thiếu final_risk");

    const vAfterDone = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId }),
    });
    assert(vAfterDone.status === 200 && vAfterDone.json?.done === true, "Gọi lại sau done phải trả done=true");
    assert(vAfterDone.json?.final_risk === rTx.json.final_risk, "final_risk không khớp bản đã lưu");

    const v404 = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: "00000000-0000-0000-0000-000000000000" }),
    });
    assert(v404.status === 404, `Kỳ vọng 404, nhận ${v404.status}`);

    const v400 = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert(v400.status === 400, `Kỳ vọng 400, nhận ${v400.status}`);

    if (runNum === 1) {
      console.log(`\n[Verify QA mẫu - ${tag}${sawFallback ? " (FALLBACK)" : ""}]:`);
      rTx.json.qa_history.forEach((item, idx) => {
        console.log(`  Q${idx + 1}: ${item.q}`);
        console.log(`  A${idx + 1}: ${item.a}`);
      });
      console.log(`  -> final_risk=${rTx.json.final_risk}\n`);
    }

    return `final_risk=${lastRes.final_risk}, qa=${rTx.json.qa_history.length}, fallback=${sawFallback}`;
  });

  // 3c. POST /api/analyze cùng transcript 2 lần -> lần 2 phải cached: true
  await runStep(tag, "3c. POST /api/analyze (cache hit lần 2 -> cached: true)", async () => {
    const cacheText =
      "Tôi là cán bộ công an điều tra. Tài khoản của bác đang liên quan đường dây rửa tiền, phải chuyển tiền ngay để xác minh và tuyệt đối không được nói với ai.";
    const r1 = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: cacheText }),
    });
    assert(r1.status === 200, `r1 ${formatResp(r1)}`);

    const r2 = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: cacheText }),
    });
    assert(r2.status === 200, `r2 ${formatResp(r2)}`);
    assert(r2.json?.cached === true, `Kỳ vọng cached=true ở lần 2, nhận ${formatResp(r2)}`);
    assert(r2.json?.risk_score === r1.json?.risk_score, "risk_score không khớp bản cache");
    return `r1_cached=${Boolean(r1.json?.cached)} (${r1.ms}ms), r2_cached=${r2.json.cached} (${r2.ms}ms)`;
  });

  // 4. guardian/pending thấy giao dịch
  await runStep(tag, "4. GET /api/guardian/pending (thấy giao dịch)", async () => {
    const r = await req("/api/guardian/pending?guardian_id=guardian_a&status=pending");
    assert(r.status === 200, `HTTP ${r.status}`);
    const ids = (r.json?.items ?? []).map((x) => x.id);
    assert(ids.includes(txCommunityId), "Không thấy giao dịch vừa tạo trong pending");
    return `count=${r.json.items.length}`;
  });

  // 5. decision block -> có dossier, status blocked, phản hồi nhanh < 4000ms (cảnh báo nếu local)
  await runStep(tag, "5. POST decision block (tạo dossier + blacklist community < 4s)", async () => {
    const r = await req(`/api/transactions/${txCommunityId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guardian_id: "guardian_a", decision: "block" }),
    });
    assert(r.status === 200, formatResp(r));
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}, ${formatResp(r)}`);
    assert(Boolean(r.json?.dossier?.id), `Thiếu dossier.id, ${formatResp(r)}`);
    assert(r.json?.dossier?.blacklisted === true, `blacklisted != true, ${formatResp(r)}`);
    assert(r.json?.dossier?.entities?.account === "1234567890", `entities.account sai, ${formatResp(r)}`);
    dossierId = r.json.dossier.id;
    let warn = "";
    if (r.ms >= 4000) {
      if (IS_LOCAL) {
        warn = ` [WARN local: ${r.ms}ms >= 4000ms]`;
        console.warn(`[WARN] ${tag} - 5. decision block local chậm (${r.ms}ms >= 4000ms)`);
      } else {
        throw new Error(`decision block quá chậm (${r.ms}ms >= 4000ms), ${formatResp(r)}`);
      }
    }
    return `dossier_id=${dossierId}, summary_source=${r.json.dossier.summary_source}, ${r.ms}ms${warn}`;
  });

  // 5b. POST /api/verify trên giao dịch đã blocked -> 409
  await runStep(tag, "5b. POST /api/verify trên giao dịch đã blocked -> 409", async () => {
    const r = await req("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txCommunityId }),
    });
    assert(r.status === 409, `Kỳ vọng 409, nhận ${r.status}`);
    return "HTTP 409 OK";
  });

  // 6. GET /api/dossier?transaction_id=... đúng dữ liệu (đợi 3.5s để quan sát summary_source nền)
  await runStep(tag, "6. GET /api/dossier (đúng dữ liệu + summary_source sau vài giây)", async () => {
    await new Promise((resolve) => setTimeout(resolve, 3500));
    const r = await req(`/api/dossier?transaction_id=${txCommunityId}`);
    assert(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.json)}`);
    assert(r.json?.id === dossierId, `id=${r.json?.id} != ${dossierId}`);
    assert(r.json?.entities?.account === "1234567890", "entities.account sai");
    assert(r.json?.blacklisted === true, "blacklisted != true");
    return `id=${r.json.id}, summary_source=${r.json.summary_source}, summary_len=${r.json.summary?.length ?? 0}`;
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
    assert(r.status === 201, formatResp(r));
    assert(r.json?.transaction?.status === "blocked", `status=${r.json?.transaction?.status}, ${formatResp(r)}`);
    assert(r.json?.screen?.verdict === "block", `verdict=${r.json?.screen?.verdict}, ${formatResp(r)}`);
    assert(r.json?.screen?.rule_hits?.includes("BLACKLIST_ACCOUNT"), `rule_hits=${JSON.stringify(r.json?.screen?.rule_hits)}`);
    assert(r.json?.screen?.blacklist_source === "community", `source=${r.json?.screen?.blacklist_source}`);
    let warn = "";
    if (r.ms >= 3000) {
      if (IS_LOCAL) {
        warn = ` [WARN local: ${r.ms}ms >= 3000ms]`;
        console.warn(`[WARN] ${tag} - 8. Miễn dịch cộng đồng local chậm (${r.ms}ms >= 3000ms)`);
      } else {
        throw new Error(`Phản hồi quá chậm (${r.ms}ms >= 3000ms), ${formatResp(r)}`);
      }
    }
    return `verdict=block, source=community, ${r.ms}ms${warn}`;
  });

  // 8b. So khớp kịch bản cộng đồng (Khối 9): user_b giao dịch pending tới STK khác + biến thể kịch bản scam
  await runStep(tag, "8b. So khớp kịch bản cộng đồng (similar_scenario + âm tính + no_match)", async () => {
    const rTxB = await req("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_b",
        recipient_account: "8877665544",
        amount: 13_000_000,
        note: "E2E scenario match",
        hour: 14,
      }),
    });
    assert(rTxB.status === 201 && rTxB.json?.transaction?.status === "pending", `txB failed: ${formatResp(rTxB)}`);
    const txBId = rTxB.json.transaction.id;

    const variantText =
      "Chào bác, tôi là cán bộ điều tra công an. Số tài khoản của bác đang dính líu đường dây rửa tiền, bác phải chuyển khoản ngay để xác minh và tuyệt đối không được nói với ai nhé.";

    const rMatch = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txBId, text: variantText }),
    });
    assert(rMatch.status === 200, `analyze variant ${formatResp(rMatch)}`);

    if (EXPECT_SCENARIO_MATCH_OFF) {
      assert(!rMatch.json?.similar_scenario, `SCENARIO_MATCH=off nhưng vẫn có similar_scenario: ${JSON.stringify(rMatch.json?.similar_scenario)}`);
    } else {
      const sim = rMatch.json?.similar_scenario;
      assert(sim && typeof sim.similarity === "number" && sim.similarity >= 0.42, `Thiếu hoặc similarity thấp: ${JSON.stringify(sim)}`);
      assert(sim.matches >= 1 && typeof sim.scam_type === "string" && typeof sim.matched_at === "string", `similar_scenario thiếu trường: ${JSON.stringify(sim)}`);
      assert(!("transcript" in sim) && !("user_id" in sim), "similar_scenario lộ transcript hoặc user_id");
      assert(rMatch.json?.risk_score >= 80, `risk_score=${rMatch.json?.risk_score} < 80`);
    }

    // Kiểm tra no_match: true -> không có similar_scenario
    const rNoMatch = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: variantText, no_match: true }),
    });
    assert(rNoMatch.status === 200, `analyze no_match ${formatResp(rNoMatch)}`);
    assert(!rNoMatch.json?.similar_scenario, "no_match=true nhưng vẫn trả similar_scenario");

    // Kiểm tra âm 1: hội thoại bình thường (ngân hàng nhắc không chia sẻ OTP) -> không có similar_scenario
    const rNormalOtp = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Thông báo từ ngân hàng: Quý khách tuyệt đối không chia sẻ mã OTP hoặc mật khẩu cho bất kỳ ai kể cả nhân viên ngân hàng. Nếu cần hỗ trợ, vui lòng gọi tổng đài chính thức in ở mặt sau thẻ.",
      }),
    });
    assert(rNormalOtp.status === 200, `analyze normal OTP ${formatResp(rNormalOtp)}`);
    assert(!rNormalOtp.json?.similar_scenario, `Thông báo OTP bình thường lại khớp similar_scenario: ${JSON.stringify(rNormalOtp.json?.similar_scenario)}`);

    // Kiểm tra âm 2: hội thoại bình thường mượn từ khóa ("tài khoản", "chuyển tiền", "xác minh") -> không có similar_scenario
    const rNormalBorrowed = await req("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Chào anh, em là nhân viên quầy giao dịch ngân hàng nơi anh mở tài khoản. Hôm qua anh có ra quầy yêu cầu xác minh lại chữ ký để nâng hạn mức chuyển tiền hàng tháng, nay hồ sơ đã duyệt xong rồi ạ. Chúc anh một ngày làm việc vui vẻ.",
      }),
    });
    assert(rNormalBorrowed.status === 200, `analyze normal borrowed ${formatResp(rNormalBorrowed)}`);
    assert(!rNormalBorrowed.json?.similar_scenario, `Hội thoại mượn từ lành mạnh lại khớp similar_scenario: ${JSON.stringify(rNormalBorrowed.json?.similar_scenario)}`);

    if (runNum === 1 && !EXPECT_SCENARIO_MATCH_OFF) {
      console.log(`\n[Sample analyze similar_scenario - ${tag}]:\n${JSON.stringify(rMatch.json, null, 2)}\n`);
    }

    return EXPECT_SCENARIO_MATCH_OFF
      ? "SCENARIO_MATCH=off OK (no match)"
      : `sim=${rMatch.json.similar_scenario.similarity}, risk=${rMatch.json.risk_score}, matches=${rMatch.json.similar_scenario.matches}`;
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
  if (!SINGLE_RUN) {
    await runFullFlow(2);
  }

  console.log(`\n=== KẾT QUẢ E2E TOÀN LUỒNG (${SINGLE_RUN ? "1 LẦN" : "2 LẦN LIÊN TIẾP"}${EXPECT_FALLBACK ? " - FALLBACK" : ""}) ===`);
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
