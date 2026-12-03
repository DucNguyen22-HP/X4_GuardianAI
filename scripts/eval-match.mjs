#!/usr/bin/env node
/**
 * Hiệu chỉnh ngưỡng SCENARIO_MATCH_THRESHOLD (thuần bộ nhớ, không ghi DB).
 * Đo:
 *  (a) Độ giống giữa 4 kịch bản scam gốc (SCAM-01..04) và 2 biến thể diễn đạt lại của chính nó.
 *  (b) Độ giống giữa các cặp kịch bản KHÁC loại (cross-scam).
 *  (c) Độ giống giữa kịch bản scam và các kịch bản bình thường (NORMAL-*, HOLDOUT-NORMAL-*).
 *
 * Chạy: node scripts/eval-match.mjs
 */

import fs from "node:fs";
import path from "node:path";

const HASH_DIM = 4096;

function normalizeTranscript(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeWords(text) {
  const norm = normalizeTranscript(text);
  return norm ? norm.split(" ") : [];
}

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function buildSparseNgramVector(text, dims = HASH_DIM) {
  const words = tokenizeWords(text);
  const tfMap = new Map();

  for (let i = 0; i < words.length; i++) {
    const uni = `1:${words[i]}`;
    tfMap.set(uni, (tfMap.get(uni) ?? 0) + 1);
    if (i + 1 < words.length) {
      const bi = `2:${words[i]}_${words[i + 1]}`;
      tfMap.set(bi, (tfMap.get(bi) ?? 0) + 1);
    }
  }

  const vec = new Map();
  for (const [term, tf] of tfMap.entries()) {
    const weight = 1 + Math.log(tf);
    const idx = fnv1a32(term) % dims;
    vec.set(idx, (vec.get(idx) ?? 0) + weight);
  }

  let normSq = 0;
  for (const v of vec.values()) normSq += v * v;
  if (normSq > 0) {
    const invNorm = 1 / Math.sqrt(normSq);
    for (const [k, v] of vec.entries()) vec.set(k, v * invNorm);
  }
  return vec;
}

function cosineSimilarity(vecA, vecB) {
  if (vecA.size === 0 || vecB.size === 0) return 0;
  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  let dot = 0;
  for (const [idx, val] of smaller.entries()) {
    const other = larger.get(idx);
    if (other !== undefined) dot += val * other;
  }
  return Math.max(0, Math.min(1, dot));
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function getScriptText(obj) {
  return String(obj.spoken_script || obj.message_example || "").trim();
}

function main() {
  const baseIds = ["SCAM-01", "SCAM-02", "SCAM-03", "SCAM-04"];
  const baseScenarios = baseIds.map((id) => {
    const data = readJson(path.join(process.cwd(), "data", "scenarios", `${id}.json`));
    const text = getScriptText(data);
    return { id, scam_type: data.expected_scam_type || data.category, text, vec: buildSparseNgramVector(text) };
  });

  const variantFiles = fs
    .readdirSync(path.join(process.cwd(), "data", "match-variants"))
    .filter((f) => f.endsWith(".json"))
    .sort();

  const samePairs = [];
  const crossPairs = [];

  for (const vf of variantFiles) {
    const vData = readJson(path.join(process.cwd(), "data", "match-variants", vf));
    const baseId = vData.base_id;
    for (const variant of vData.variants) {
      const vVec = buildSparseNgramVector(variant.spoken_script);
      for (const base of baseScenarios) {
        const sim = cosineSimilarity(vVec, base.vec);
        if (base.id === baseId) {
          samePairs.push({ variant: variant.id, base: base.id, sim });
        } else {
          crossPairs.push({ variant: variant.id, base: base.id, sim });
        }
      }
    }
  }

  // Also check base-to-base cross pairs
  for (let i = 0; i < baseScenarios.length; i++) {
    for (let j = i + 1; j < baseScenarios.length; j++) {
      const sim = cosineSimilarity(baseScenarios[i].vec, baseScenarios[j].vec);
      crossPairs.push({ variant: baseScenarios[i].id, base: baseScenarios[j].id, sim });
    }
  }

  const normalFiles = [
    ...fs
      .readdirSync(path.join(process.cwd(), "data", "scenarios"))
      .filter((f) => f.startsWith("NORMAL-") && f.endsWith(".json"))
      .map((f) => ({ id: f.replace(/\.json$/, ""), p: path.join(process.cwd(), "data", "scenarios", f) })),
    ...fs
      .readdirSync(path.join(process.cwd(), "data", "holdout"))
      .filter((f) => f.startsWith("HOLDOUT-NORMAL-") && f.endsWith(".json"))
      .map((f) => ({ id: f.replace(/\.json$/, ""), p: path.join(process.cwd(), "data", "holdout", f) })),
  ];

  const normalPairs = [];
  for (const nf of normalFiles) {
    const nData = readJson(nf.p);
    const nVec = buildSparseNgramVector(getScriptText(nData));
    for (const base of baseScenarios) {
      const sim = cosineSimilarity(nVec, base.vec);
      normalPairs.push({ normal: nf.id, base: base.id, sim });
    }
  }

  console.log("=== (a) CÙNG KỊCH BẢN (Base vs Paraphrase Variant) ===");
  for (const p of samePairs) {
    console.log(`  ${p.variant.padEnd(12)} <-> ${p.base.padEnd(10)} : ${p.sim.toFixed(4)}`);
  }

  console.log("\n=== (b) KHÁC LOẠI KỊCH BẢN SCAM (Cross-scam, top 8 cao nhất) ===");
  const crossSorted = [...crossPairs].sort((a, b) => b.sim - a.sim);
  for (const p of crossSorted.slice(0, 8)) {
    console.log(`  ${p.variant.padEnd(12)} <-> ${p.base.padEnd(10)} : ${p.sim.toFixed(4)}`);
  }

  const borrowedNormal = {
    id: "NORMAL-BORROWED-01",
    text: "Chào anh, em là nhân viên quầy giao dịch ngân hàng nơi anh mở tài khoản. Hôm qua anh có ra quầy yêu cầu xác minh lại chữ ký để nâng hạn mức chuyển tiền hàng tháng, nay hồ sơ đã duyệt xong rồi ạ. Chúc anh một ngày làm việc vui vẻ.",
  };
  const borrowedVec = buildSparseNgramVector(borrowedNormal.text);
  const borrowedPairs = baseScenarios.map((base) => ({
    normal: borrowedNormal.id,
    base: base.id,
    sim: cosineSimilarity(borrowedVec, base.vec),
  }));

  console.log("\n=== (c) SCAM vs BÌNH THƯỜNG (top 8 cao nhất) ===");
  const normalSorted = [...normalPairs].sort((a, b) => b.sim - a.sim);
  for (const p of normalSorted.slice(0, 8)) {
    console.log(`  ${p.normal.padEnd(18)} <-> ${p.base.padEnd(10)} : ${p.sim.toFixed(4)}`);
  }

  console.log("\n=== (d) HỘI THOẠI BÌNH THƯỜNG MƯỢN TỪ KHÓA (NORMAL-BORROWED-01) ===");
  for (const p of borrowedPairs) {
    console.log(`  ${p.normal.padEnd(18)} <-> ${p.base.padEnd(10)} : ${p.sim.toFixed(4)}`);
  }

  const minSame = Math.min(...samePairs.map((p) => p.sim));
  const maxSame = Math.max(...samePairs.map((p) => p.sim));
  const maxCross = crossSorted[0]?.sim ?? 0;
  const maxNormal = normalSorted[0]?.sim ?? 0;
  const maxNegative = Math.max(maxCross, maxNormal);

  console.log("\n=== TỔNG KẾT PHÂN BỐ ===");
  console.log(`(a) Cùng kịch bản   : min=${minSame.toFixed(4)}, max=${maxSame.toFixed(4)}`);
  console.log(`(b) Khác loại scam  : max=${maxCross.toFixed(4)}`);
  console.log(`(c) Scam vs Thường  : max=${maxNormal.toFixed(4)}`);
  console.log(`Biên âm tối đa (max(b,c)) = ${maxNegative.toFixed(4)}`);

  for (const th of [0.25, 0.30, 0.35, 0.40, 0.45, 0.50]) {
    const tp = samePairs.filter((p) => p.sim >= th).length;
    const fpCross = crossPairs.filter((p) => p.sim >= th).length;
    const fpNorm = normalPairs.filter((p) => p.sim >= th).length;
    console.log(
      `  Ngưỡng ${th.toFixed(2)}: (a) khớp ${tp}/${samePairs.length}, (b) nhầm ${fpCross}/${crossPairs.length}, (c) nhầm ${fpNorm}/${normalPairs.length}`
    );
  }
}

main();
