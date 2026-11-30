import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const filePath = process.argv[2] || path.join("data", "audio", "SCAM-01.mp3");

const EXT_TO_MIME = {
  ".mp3": "audio/mp3",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".webm": "audio/webm",
};

async function main() {
  if (!fs.existsSync(filePath)) {
    console.error(`Không tìm thấy tệp âm thanh: ${filePath}`);
    console.error("Gợi ý: node scripts/test-stt.mjs data/audio/SCAM-01.mp3");
    process.exit(1);
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = EXT_TO_MIME[ext] || "audio/mp3";
  const buffer = fs.readFileSync(filePath);
  const audio_base64 = buffer.toString("base64");

  console.log(`Đang gửi ${filePath} (${mime}, ${(buffer.length / 1024).toFixed(1)} KB) tới ${BASE_URL}/api/analyze...`);
  const started = Date.now();
  const res = await fetch(`${BASE_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audio_base64, mime }),
  });
  const elapsed = Date.now() - started;

  const data = await res.json().catch(() => ({}));
  console.log(`HTTP ${res.status} (${elapsed} ms)`);
  if (!res.ok) {
    console.error("Lỗi:", data);
    process.exit(1);
  }

  console.log("\n--- Transcript ---");
  console.log(data.transcript);
  console.log("\n--- Kết quả phân tích ---");
  console.log(
    JSON.stringify(
      {
        risk_score: data.risk_score,
        signals: data.signals,
        scam_type: data.scam_type,
        evidence_quotes: data.evidence_quotes,
        fallback: data.fallback ?? false,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("Test STT thất bại:", err);
  process.exit(1);
});
