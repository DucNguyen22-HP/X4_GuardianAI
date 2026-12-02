#!/usr/bin/env node
/**
 * Smoke test nhanh cho bản deploy (Vercel hoặc local khi truyền BASE_URL).
 * Bắt buộc truyền biến môi trường BASE_URL (không mặc định localhost).
 * KHÔNG gọi /api/reset-demo có khóa.
 */
import fs from "node:fs";
import path from "node:path";

const RAW_BASE_URL = (process.env.BASE_URL || "").trim();
if (!RAW_BASE_URL) {
  console.error("Lỗi: Thiếu biến môi trường BASE_URL. Ví dụ PowerShell: $env:BASE_URL=\"https://x4-guardian-ai.vercel.app\"; node scripts/smoke-live.mjs");
  process.exit(1);
}
const BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

const results = [];

function record(name, status, detail = "") {
  results.push({ name, status, detail });
}

function discoverPages(appDir) {
  const routes = ["/"];
  function walk(dir, prefix) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "api" || entry.name.startsWith("_")) continue;
      const full = path.join(dir, entry.name);
      const routePath = `${prefix}/${entry.name}`;
      if (fs.existsSync(path.join(full, "page.tsx")) || fs.existsSync(path.join(full, "page.js"))) {
        routes.push(routePath);
      }
      walk(full, routePath);
    }
  }
  walk(appDir, "");
  return Array.from(new Set(routes));
}

async function fetchWithInfo(urlPath, options = {}) {
  const started = Date.now();
  const res = await fetch(`${BASE_URL}${urlPath}`, options);
  const ms = Date.now() - started;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, ms };
}

async function main() {
  console.log(`Đang chạy smoke-live tại ${BASE_URL}...\n`);

  // 1. Kiểm tra GET / và tất cả các trang có page.tsx trong app/
  const pages = discoverPages(path.join(process.cwd(), "app"));
  for (const p of pages) {
    try {
      const r = await fetchWithInfo(p);
      if (r.status === 200) {
        record(`GET ${p}`, "PASS", `HTTP 200 (${r.ms}ms)`);
      } else {
        record(`GET ${p}`, "FAIL", `HTTP ${r.status} ${r.text.slice(0, 120)}`);
      }
    } catch (err) {
      record(`GET ${p}`, "FAIL", err instanceof Error ? err.message : String(err));
    }
  }

  // 2. GET /api/health?deep=1
  try {
    const r = await fetchWithInfo("/api/health?deep=1");
    const j = r.json;
    const ok =
      r.status === 200 &&
      j?.ok === true &&
      j?.supabase_ok === true &&
      j?.supabase_fallback_active === false;
    const meta = `commit=${j?.commit ?? "?"}, env=${j?.env ?? "?"}, llm_chain=${JSON.stringify(j?.llm_chain ?? [])}, stt_chain=${JSON.stringify(j?.stt_chain ?? [])}`;
    if (ok) {
      record("GET /api/health?deep=1", "PASS", `${meta}, llm_ok=${j?.llm_ok} (${r.ms}ms)`);
    } else {
      record("GET /api/health?deep=1", "FAIL", `HTTP ${r.status} ${meta} ${r.text.slice(0, 200)}`);
    }
  } catch (err) {
    record("GET /api/health?deep=1", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // 3. POST /api/screen với STK seed 9704000011112222 -> block
  try {
    const r = await fetchWithInfo("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "user_a",
        recipient_account: "9704000011112222",
        amount: 1_000_000,
        hour: 14,
      }),
    });
    if (r.status === 200 && r.json?.verdict === "block") {
      record("POST /api/screen (seed blacklist)", "PASS", `verdict=block (${r.ms}ms)`);
    } else {
      record("POST /api/screen (seed blacklist)", "FAIL", `HTTP ${r.status} ${r.text.slice(0, 200)}`);
    }
  } catch (err) {
    record("POST /api/screen (seed blacklist)", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // 4. POST /api/analyze với đoạn text scam ngắn + no_cache: true
  try {
    const r = await fetchWithInfo("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Tôi là cán bộ công an, tài khoản bác liên quan rửa tiền, chuyển tiền xác minh ngay và giữ bí mật.",
        no_cache: true,
      }),
    });
    if (r.status === 200 && typeof r.json?.risk_score === "number") {
      if (r.json?.fallback === true) {
        record("POST /api/analyze (no_cache)", "WARN", `fallback=true, risk_score=${r.json.risk_score} (${r.ms}ms)`);
      } else {
        record(
          "POST /api/analyze (no_cache)",
          "PASS",
          `risk_score=${r.json.risk_score}, provider=${r.json.provider || "?"} (${r.ms}ms)`
        );
      }
    } else {
      record("POST /api/analyze (no_cache)", "FAIL", `HTTP ${r.status} ${r.text.slice(0, 200)}`);
    }
  } catch (err) {
    record("POST /api/analyze (no_cache)", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // 5. POST /api/reset-demo KHÔNG header -> 401
  try {
    const r = await fetchWithInfo("/api/reset-demo", { method: "POST" });
    if (r.status === 401) {
      record("POST /api/reset-demo (no key -> 401)", "PASS", `HTTP 401 (${r.ms}ms)`);
    } else {
      record("POST /api/reset-demo (no key -> 401)", "FAIL", `HTTP ${r.status} ${r.text.slice(0, 200)}`);
    }
  } catch (err) {
    record("POST /api/reset-demo (no key -> 401)", "FAIL", err instanceof Error ? err.message : String(err));
  }

  console.table(results);
  const failed = results.filter((r) => r.status === "FAIL");
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
