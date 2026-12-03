import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const SCENARIO_DIR_RAW = process.env.SCENARIO_DIR || "data/scenarios";
const SCENARIOS_DIR = path.isAbsolute(SCENARIO_DIR_RAW)
  ? SCENARIO_DIR_RAW
  : path.join(process.cwd(), SCENARIO_DIR_RAW);
const IS_HOLDOUT = SCENARIO_DIR_RAW.replace(/\\/g, "/").includes("holdout");
const SECTION_TITLE = IS_HOLDOUT ? "## Bộ giữ lại (`data/holdout`)" : "## Bộ chỉnh (`data/scenarios`)";
const OUT_FILE = path.join(process.cwd(), "docs", "eval-results.md");
const THRESHOLD = 70;
const DELAY_MS = 2500;

const EXPECTED_SCAM_TYPE_MAP = {
  none: ["không lừa đảo"],
  "không lừa đảo": ["không lừa đảo"],
  fake_delivery_fee: ["giả shipper/hải quan"],
  "giả shipper/hải quan": ["giả shipper/hải quan"],
  fake_recruitment_task_scam: ["đầu tư/việc nhẹ lương cao"],
  "đầu tư/việc nhẹ lương cao": ["đầu tư/việc nhẹ lương cao"],
  family_emergency_impersonation: ["người thân cấp cứu"],
  "người thân cấp cứu": ["người thân cấp cứu"],
  fake_bank_account_verification: ["giả ngân hàng/cskh"],
  "giả ngân hàng/cskh": ["giả ngân hàng/cskh"],
  fake_2fa_credential_theft: ["giả ngân hàng/cskh", "khác"],
  fake_subscription_renewal: ["giả ngân hàng/cskh", "khác"],
  fake_overpayment_refund: ["giả ngân hàng/cskh", "khác"],
  fake_prize_gift_card: ["khác"],
  "giả danh công an": ["giả danh công an"],
  "khác": ["khác"],
};

function normText(s) {
  return String(s || "").trim().toLowerCase();
}

function isScamTypeMatch(expectedRaw, actualRaw) {
  const exp = normText(expectedRaw);
  const act = normText(actualRaw);
  if (!exp) return true;
  const allowed = EXPECTED_SCAM_TYPE_MAP[exp] || [exp];
  return allowed.includes(act);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchHealth() {
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return { provider: "unknown", model: "unknown" };
}

async function postAnalyzeWithRetry(text, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const started = Date.now();
    const res = await fetch(`${BASE_URL}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, no_cache: true, no_match: true }),
    });
    const latencyMs = Date.now() - started;

    if (res.status === 429 && attempt < maxRetries) {
      const waitMs = 5000 * (attempt + 1);
      console.warn(`  [429] Rate limited, chờ ${waitMs / 1000}s rồi thử lại...`);
      await sleep(waitMs);
      continue;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (attempt < maxRetries && res.status >= 500) {
        const waitMs = 4000 * (attempt + 1);
        console.warn(`  [${res.status}] Lỗi tạm thời, chờ ${waitMs / 1000}s rồi thử lại...`);
        await sleep(waitMs);
        continue;
      }
      throw new Error(`HTTP ${res.status}: ${data.error || "Unknown error"}`);
    }
    return { data, latencyMs };
  }
  throw new Error("Vượt quá số lần thử lại");
}

function upsertSectionInMarkdown(existingMd, sectionHeading, newSectionBody) {
  const header = "# Kết quả đánh giá `/api/analyze`\n";
  const body = existingMd && existingMd.includes("## Bộ ") ? existingMd : header;
  const escapedHeading = sectionHeading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sectionRegex = new RegExp(`${escapedHeading}[\\s\\S]*?(?=\\n## Bộ |$)`, "m");
  if (sectionRegex.test(body)) {
    return body.replace(sectionRegex, newSectionBody.trim()).trimEnd() + "\n";
  }
  return body.trimEnd() + "\n\n" + newSectionBody.trim() + "\n";
}

async function main() {
  const health = await fetchHealth();
  const files = fs
    .readdirSync(SCENARIOS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const rows = [];
  const labelMode = IS_HOLDOUT ? "BỘ GIỮ LẠI" : "BỘ CHỈNH";
  console.log(`Đang đánh giá [${labelMode}] (${files.length} kịch bản từ ${SCENARIO_DIR_RAW}) tại ${BASE_URL} (provider=${health.provider}, model=${health.model})...\n`);

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const scenario = JSON.parse(fs.readFileSync(path.join(SCENARIOS_DIR, file), "utf8"));
    const id = scenario.id || file.replace(/\.json$/, "");
    const label = scenario.scenario_type; // "scam" | "normal"
    const expectedScamType = scenario.expected_scam_type || "";
    const text = (scenario.spoken_script || scenario.message_example || "").trim();

    try {
      const { data, latencyMs } = await postAnalyzeWithRetry(text);
      const score = Number(data.risk_score ?? 0);
      const predictedScam = score >= THRESHOLD;
      const expectedScam = label === "scam";
      const correct = predictedScam === expectedScam;
      const scamTypeMatch = isScamTypeMatch(expectedScamType, data.scam_type);

      rows.push({
        id,
        label,
        score,
        scam_type: data.scam_type || "-",
        expectedScamType,
        scamTypeMatch,
        correct,
        latencyMs,
        provider: data.provider || health.provider || "-",
        signals: data.signals || {},
        error: null,
      });

      console.log(
        `${id.padEnd(16)} | ${label.padEnd(6)} | score=${String(score).padStart(3)} | ${String(data.scam_type || "-").padEnd(26)} | type=${scamTypeMatch ? "ĐÚNG" : "SAI "} | ${correct ? "ĐÚNG" : "SAI"} | ${latencyMs}ms (${data.provider || "-"})`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      rows.push({
        id,
        label,
        score: null,
        scam_type: "ERROR",
        expectedScamType,
        scamTypeMatch: false,
        correct: false,
        latencyMs: 0,
        provider: "-",
        signals: null,
        error: message,
      });
      console.error(`${id.padEnd(16)} | ${label.padEnd(6)} | LỖI: ${message}`);
    }

    if (i < files.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  const scamRows = rows.filter((r) => r.label === "scam");
  const normalRows = rows.filter((r) => r.label === "normal");
  const validRows = rows.filter((r) => r.score !== null);

  const scamDetected = scamRows.filter((r) => r.score !== null && r.score >= THRESHOLD).length;
  const falsePositives = normalRows.filter((r) => r.score !== null && r.score >= THRESHOLD).length;
  const typeMatched = validRows.filter((r) => r.scamTypeMatch).length;

  const detectionRate = scamRows.length ? ((scamDetected / scamRows.length) * 100).toFixed(1) : "0.0";
  const fpRate = normalRows.length ? ((falsePositives / normalRows.length) * 100).toFixed(1) : "0.0";
  const typeRate = validRows.length ? ((typeMatched / validRows.length) * 100).toFixed(1) : "0.0";
  const avgLatency = validRows.length
    ? Math.round(validRows.reduce((acc, r) => acc + r.latencyMs, 0) / validRows.length)
    : 0;

  console.log(`\n=== TỔNG KẾT [${labelMode}] ===`);
  console.log(`Tỷ lệ phát hiện (scam >= ${THRESHOLD}): ${scamDetected}/${scamRows.length} (${detectionRate}%)`);
  console.log(`Tỷ lệ báo nhầm (normal >= ${THRESHOLD}): ${falsePositives}/${normalRows.length} (${fpRate}%)`);
  console.log(`Độ chính xác scam_type: ${typeMatched}/${validRows.length} (${typeRate}%)`);
  console.log(`Độ trễ trung bình: ${avgLatency} ms`);

  const now = new Date().toISOString();
  const sectionLines = [
    SECTION_TITLE,
    "",
    `- **Thời gian chạy**: ${now}`,
    `- **Provider**: \`${health.provider}\` (thực tế: \`${validRows[0]?.provider || health.provider}\`)`,
    `- **Model**: \`${health.model}\``,
    `- **Ngưỡng phát hiện lừa đảo**: \`risk_score >= ${THRESHOLD}\``,
    `- **Tỷ lệ phát hiện (Scam Detection Rate)**: ${scamDetected}/${scamRows.length} (${detectionRate}%)`,
    `- **Tỷ lệ báo nhầm (False Positive Rate)**: ${falsePositives}/${normalRows.length} (${fpRate}%)`,
    `- **Độ chính xác \`scam_type\`**: ${typeMatched}/${validRows.length} (${typeRate}%)`,
    `- **Độ trễ trung bình**: ${avgLatency} ms`,
    "",
    "| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |",
    "|---|---|---:|---|---|---|---|---:|",
  ];

  for (const r of rows) {
    const sigStr = r.signals
      ? `${r.signals.urgency ?? 0}/${r.signals.legal_threat ?? 0}/${r.signals.isolation ?? 0}/${r.signals.transfer_demand ?? 0}`
      : "-";
    const verdictStr = r.error ? `Lỗi (${r.error})` : r.correct ? "Đúng" : "Sai";
    const typeStr = r.error ? "-" : r.scamTypeMatch ? "Đúng" : `Sai (kỳ vọng: ${r.expectedScamType})`;
    sectionLines.push(
      `| ${r.id} | ${r.label} | ${r.score ?? "-"} | ${sigStr} | ${r.scam_type} | ${typeStr} | ${verdictStr} | ${r.latencyMs} |`
    );
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const existingMd = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, "utf8") : "";
  const updatedMd = upsertSectionInMarkdown(existingMd, SECTION_TITLE, sectionLines.join("\n"));
  fs.writeFileSync(OUT_FILE, updatedMd, "utf8");
  console.log(`\nĐã ghi báo cáo vào ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
