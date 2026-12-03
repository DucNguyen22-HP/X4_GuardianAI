#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const AUDIO_DIR = path.join(process.cwd(), "data", "audio");
const SCENARIOS_DIR = path.join(process.cwd(), "data", "scenarios");
const OUT_FILE = path.join(process.cwd(), "docs", "eval-stt.md");
const DELAY_MS = 2500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeWords(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function wordErrorRate(refText, hypText) {
  const ref = normalizeWords(refText);
  const hyp = normalizeWords(hypText);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;

  const dp = Array.from({ length: ref.length + 1 }, () => new Array(hyp.length + 1).fill(0));
  for (let i = 0; i <= ref.length; i++) dp[i][0] = i;
  for (let j = 0; j <= hyp.length; j++) dp[0][j] = j;

  for (let i = 1; i <= ref.length; i++) {
    for (let j = 1; j <= hyp.length; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[ref.length][hyp.length] / ref.length;
}

async function fetchHealth() {
  try {
    const res = await fetch(`${BASE_URL}/api/health?deep=1`);
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return { stt_provider: "unknown", stt_model: "unknown" };
}

async function main() {
  const health = await fetchHealth();
  const files = fs
    .readdirSync(AUDIO_DIR)
    .filter((f) => f.endsWith(".mp3"))
    .sort();

  console.log(`Đang đo STT trên ${files.length} file audio tại ${BASE_URL} (stt_provider=${health.stt_provider}, stt_model=${health.stt_model})...\n`);

  const rows = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const id = file.replace(/\.mp3$/, "");
    const scenarioPath = path.join(SCENARIOS_DIR, `${id}.json`);
    const scenario = JSON.parse(fs.readFileSync(scenarioPath, "utf8"));
    const refText = (scenario.spoken_script || scenario.message_example || "").trim();
    const audioBase64 = fs.readFileSync(path.join(AUDIO_DIR, file)).toString("base64");

    const started = Date.now();
    try {
      const res = await fetch(`${BASE_URL}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio_base64: audioBase64, mime: "audio/mp3", no_cache: true, no_match: true }),
      });
      const latencyMs = Date.now() - started;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${data.error || "Unknown error"}`);
      }

      const hypText = String(data.transcript || "");
      const wer = wordErrorRate(refText, hypText);
      const werPct = (wer * 100).toFixed(1);
      rows.push({
        id,
        wer,
        werPct,
        latencyMs,
        provider: data.provider || health.stt_provider || "-",
        refWords: normalizeWords(refText).length,
        hypWords: normalizeWords(hypText).length,
        error: null,
      });
      console.log(`${id.padEnd(10)} | WER=${werPct.padStart(5)}% | ${String(latencyMs).padStart(5)}ms | chat_provider=${data.provider || "-"}`);
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = err instanceof Error ? err.message : String(err);
      rows.push({ id, wer: null, werPct: "ERR", latencyMs, provider: "ERROR", error: msg });
      console.error(`${id.padEnd(10)} | LỖI: ${msg}`);
    }

    if (i < files.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  const valid = rows.filter((r) => r.wer !== null);
  const avgWer = valid.length ? ((valid.reduce((s, r) => s + r.wer, 0) / valid.length) * 100).toFixed(1) : "N/A";
  const avgLatency = valid.length ? Math.round(valid.reduce((s, r) => s + r.latencyMs, 0) / valid.length) : 0;

  console.log(`\n=== TỔNG KẾT STT ===`);
  console.log(`Số file thành công: ${valid.length}/${rows.length}`);
  console.log(`WER trung bình: ${avgWer}%`);
  console.log(`Độ trễ trung bình (STT + Analyze): ${avgLatency} ms`);

  const lines = [
    "# Kết quả đo STT (`/api/analyze` với `audio_base64`)",
    "",
    `- **Ngày đo**: ${new Date().toISOString()}`,
    `- **STT Provider cấu hình**: \`${health.stt_provider}\` (chain: \`${(health.stt_chain || []).join(",") || "groq,gemini"}\`)`,
    `- **STT Model**: \`${health.stt_model}\``,
    `- **Số file kiểm thử**: ${valid.length}/${rows.length}`,
    `- **WER trung bình**: ${avgWer}%`,
    `- **Độ trễ trung bình (STT + Analyze)**: ${avgLatency} ms`,
    "",
    "| ID | WER (%) | Số từ gốc / STT | Độ trễ (ms) | Trạng thái |",
    "|---|---:|---:|---:|---|",
  ];

  for (const r of rows) {
    lines.push(
      `| ${r.id} | ${r.werPct} | ${r.error ? "-" : `${r.refWords} / ${r.hypWords}`} | ${r.latencyMs} | ${r.error ? `Lỗi: ${r.error}` : "OK"} |`
    );
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, lines.join("\n") + "\n", "utf8");
  console.log(`\nĐã ghi báo cáo STT vào ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Eval STT failed:", err);
  process.exit(1);
});
