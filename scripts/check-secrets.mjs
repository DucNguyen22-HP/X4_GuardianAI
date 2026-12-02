#!/usr/bin/env node
/**
 * Quét bí mật trong mã nguồn (git ls-files + tệp untracked không bị ignore),
 * kiểm tra .gitignore và .env.example.
 * TUYỆT ĐỐI không in giá trị bí mật khớp.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BINARY_EXTS = new Set([
  ".mp3", ".wav", ".ogg", ".flac", ".aac", ".webm", ".m4a",
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip",
]);

const SECRET_RULES = [
  { name: "OpenRouter key (sk-or-)", re: new RegExp("sk-" + "or-[A-Za-z0-9_-]{8,}") },
  { name: "Groq key (gsk_)", re: new RegExp("gsk" + "_[A-Za-z0-9_-]{8,}") },
  { name: "OpenAI/SK key (sk-...)", re: new RegExp("\\bsk" + "-[A-Za-z0-9_-]{16,}") },
  { name: "Google API key (AIza...)", re: new RegExp("AI" + "za[0-9A-Za-z_-]{20,}") },
  { name: "JWT token (eyJ...)", re: new RegExp("eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}") },
  {
    name: "SERVICE_ROLE kèm giá trị cứng",
    re: /SERVICE_ROLE[A-Z0-9_]*\s*[:=]\s*["']?[A-Za-z0-9._-]{12,}["']?/i,
  },
  {
    name: "x-reset-key kèm giá trị cứng",
    re: /["']x-reset-key["']\s*:\s*["'][A-Za-z0-9._-]{4,}["']/i,
  },
  {
    name: "URL chứa thông tin đăng nhập (user:pass@)",
    re: /https?:\/\/[^/\s:@"'`]+:[^/\s@"'`]+@[^/\s"'`]+/i,
  },
];

function collectFiles() {
  const files = new Set();
  try {
    const tracked = execSync("git ls-files", { encoding: "utf8" })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const f of tracked) files.add(f);
  } catch {
    // fallback nếu không có git
  }

  try {
    const untracked = execSync("git ls-files --others --exclude-standard", { encoding: "utf8" })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const f of untracked) files.add(f);
  } catch {
    // ignore
  }

  return Array.from(files).filter((f) => {
    const norm = f.replace(/\\/g, "/");
    if (norm.startsWith("node_modules/") || norm.startsWith(".next/") || norm.startsWith(".git/")) return false;
    if (/^\.env(\.|$)/i.test(path.basename(norm)) && path.basename(norm) !== ".env.example") return false;
    if (BINARY_EXTS.has(path.extname(norm).toLowerCase())) return false;
    return fs.existsSync(f) && fs.statSync(f).isFile();
  });
}

function checkGitignore(issues) {
  if (!fs.existsSync(".gitignore")) {
    issues.push(".gitignore không tồn tại");
    return;
  }
  const content = fs.readFileSync(".gitignore", "utf8");
  const lines = content.split(/\r?\n/).map((l) => l.trim());
  const required = [".env*", "!.env.example", "node_modules/", ".next/", "*.zip"];
  for (const req of required) {
    const found = lines.some((l) => l === req || l === req.replace(/\/$/, ""));
    if (!found) {
      issues.push(`.gitignore thiếu quy tắc: ${req}`);
    }
  }
}

function checkEnvExample(issues) {
  if (!fs.existsSync(".env.example")) {
    issues.push(".env.example không tồn tại");
    return;
  }
  const lines = fs.readFileSync(".env.example", "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) {
      issues.push(`.env.example:${idx + 1}: dòng không đúng định dạng KEY=`);
      return;
    }
    const val = trimmed.slice(eqIdx + 1).trim();
    if (val.length > 0) {
      issues.push(`.env.example:${idx + 1}: có giá trị không rỗng (phải để trống)`);
    }
  });
}

function main() {
  const issues = [];
  checkGitignore(issues);
  checkEnvExample(issues);

  const files = collectFiles();
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const rule of SECRET_RULES) {
        if (rule.re.test(line)) {
          issues.push(`${file}:${idx + 1}: phát hiện mẫu [${rule.name}]`);
        }
      }
    });
  }

  if (issues.length > 0) {
    console.error("PHÁT HIỆN VẤN ĐỀ BẢO MẬT / CẤU HÌNH:");
    for (const item of issues) {
      console.error(` - ${item}`);
    }
    process.exit(1);
  }

  console.log(`check-secrets PASS: đã quét ${files.length} tệp, .gitignore và .env.example đều sạch.`);
}

main();
