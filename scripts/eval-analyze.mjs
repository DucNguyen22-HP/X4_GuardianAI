import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const SCENARIOS_DIR = path.join(process.cwd(), "data", "scenarios");
const OUT_FILE = path.join(process.cwd(), "docs", "eval-results.md");
const THRESHOLD = 70;
const DELAY_MS = 3000;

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
      body: JSON.stringify({ text }),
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

async function main() {
  const health = await fetchHealth();
  const files = fs
    .readdirSync(SCENARIOS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const rows = [];
  console.log(`Đang đánh giá ${files.length} kịch bản tại ${BASE_URL} (provider=${health.provider}, model=${health.model})...\n`);

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const scenario = JSON.parse(fs.readFileSync(path.join(SCENARIOS_DIR, file), "utf8"));
    const id = scenario.id || file.replace(/\.json$/, "");
    const label = scenario.scenario_type; // "scam" | "normal"
    const text = (scenario.spoken_script || scenario.message_example || "").trim();

    try {
      const { data, latencyMs } = await postAnalyzeWithRetry(text);
      const score = Number(data.risk_score ?? 0);
      const predictedScam = score >= THRESHOLD;
      const expectedScam = label === "scam";
      const correct = predictedScam === expectedScam;

      rows.push({
        id,
        label,
        score,
        scam_type: data.scam_type || "-",
        correct,
        latencyMs,
        signals: data.signals || {},
        error: null,
      });

      console.log(
        `${id.padEnd(10)} | ${label.padEnd(6)} | score=${String(score).padStart(3)} | ${String(data.scam_type || "-").padEnd(28)} | ${correct ? "ĐÚNG" : "SAI"} | ${latencyMs}ms`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      rows.push({
        id,
        label,
        score: null,
        scam_type: "ERROR",
        correct: false,
        latencyMs: 0,
        signals: null,
        error: message,
      });
      console.error(`${id.padEnd(10)} | ${label.padEnd(6)} | LỖI: ${message}`);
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

  const detectionRate = scamRows.length ? ((scamDetected / scamRows.length) * 100).toFixed(1) : "0.0";
  const fpRate = normalRows.length ? ((falsePositives / normalRows.length) * 100).toFixed(1) : "0.0";
  const avgLatency = validRows.length
    ? Math.round(validRows.reduce((acc, r) => acc + r.latencyMs, 0) / validRows.length)
    : 0;

  console.log("\n=== TỔNG KẾT ===");
  console.log(`Tỷ lệ phát hiện (scam >= ${THRESHOLD}): ${scamDetected}/${scamRows.length} (${detectionRate}%)`);
  console.log(`Tỷ lệ báo nhầm (normal >= ${THRESHOLD}): ${falsePositives}/${normalRows.length} (${fpRate}%)`);
  console.log(`Độ trễ trung bình: ${avgLatency} ms`);

  const now = new Date().toISOString();
  const mdLines = [
    "# Kết quả đánh giá `/api/analyze`",
    "",
    `- **Thời gian chạy**: ${now}`,
    `- **Provider**: \`${health.provider}\``,
    `- **Model**: \`${health.model}\``,
    `- **Ngưỡng phát hiện lừa đảo**: \`risk_score >= ${THRESHOLD}\``,
    "",
    "## Tổng hợp",
    "",
    `- **Tỷ lệ phát hiện (Scam Detection Rate)**: ${scamDetected}/${scamRows.length} (${detectionRate}%)`,
    `- **Tỷ lệ báo nhầm (False Positive Rate)**: ${falsePositives}/${normalRows.length} (${fpRate}%)`,
    `- **Độ trễ trung bình**: ${avgLatency} ms`,
    "",
    "## Chi tiết từng kịch bản",
    "",
    "| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | Kết quả | Độ trễ (ms) |",
    "|---|---|---:|---|---|---|---:|",
  ];

  for (const r of rows) {
    const sigStr = r.signals
      ? `${r.signals.urgency ?? 0}/${r.signals.legal_threat ?? 0}/${r.signals.isolation ?? 0}/${r.signals.transfer_demand ?? 0}`
      : "-";
    const verdictStr = r.error ? `Lỗi (${r.error})` : r.correct ? "Đúng" : "Sai";
    mdLines.push(
      `| ${r.id} | ${r.label} | ${r.score ?? "-"} | ${sigStr} | ${r.scam_type} | ${verdictStr} | ${r.latencyMs} |`
    );
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, mdLines.join("\n") + "\n", "utf8");
  console.log(`\nĐã ghi báo cáo vào ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
