# Hướng dẫn Deploy lên Vercel (`x4-guardian-ai`)

## 1. Biến môi trường cần cấu hình trên Vercel
Vào **Project Settings → Environment Variables**, thêm các biến sau và **nhớ tick chọn `Production`** (có thể tick thêm `Preview` nếu cần):

| Tên biến | Ý nghĩa |
|---|---|
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Service Role Key của Supabase (chỉ dùng phía server) |
| `LLM_PROVIDER` | Provider chat chính (đặt `groq`) |
| `LLM_PROVIDER_CHAIN` | Chuỗi dự phòng chat (`groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,openrouter`) |
| `STT_PROVIDER_CHAIN` | Chuỗi dự phòng STT (`groq,gemini` hoặc `groq`) |
| `GROQ_API_KEY` | API key của Groq (dùng cho cả Chat & Whisper STT) |
| `GROQ_MODEL` | Model chat Groq mặc định (`openai/gpt-oss-120b`) |
| `GROQ_STT_MODEL` | Model STT Groq (`whisper-large-v3`) |
| `OPENROUTER_API_KEY` | API key dự phòng của OpenRouter |
| `OPENROUTER_MODEL` | Model dự phòng OpenRouter (vd `baidu/ernie-5.5-flash-preview:free`) |
| `RESET_KEY` | Khóa bảo vệ `POST /api/reset-demo` qua header `x-reset-key` |
| `RESET_SECRET_KEY` | Khóa dự phòng tương thích cho `/api/reset-demo` (tùy chọn nếu đã đặt `RESET_KEY`) |
| `SCENARIO_MATCH` | Bật/tắt so khớp kịch bản cộng đồng trong `/api/analyze` (mặc định bật; đặt `"off"` để tắt) |

> **Danh sách đầy đủ mọi `process.env.*` mà mã nguồn (`app/`, `lib/`) thực sự đọc**:
> - Đang dùng chính: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LLM_PROVIDER`, `LLM_PROVIDER_CHAIN`, `STT_PROVIDER_CHAIN`, `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_STT_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `RESET_KEY`, `RESET_SECRET_KEY`.
> - Tự động do Vercel cung cấp: `VERCEL_GIT_COMMIT_SHA`, `VERCEL_ENV`.
> - Tùy chọn / dự phòng chưa dùng nếu không cấu hình: `STT_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENROUTER_SITE_URL`, `SCENARIO_MATCH`.

## 2. Các bước deploy
1. Chạy kiểm tra bí mật trước khi đẩy code:
   ```powershell
   node scripts/check-secrets.mjs
   ```
2. Tự `git add`, `git commit`, `git push` lên nhánh triển khai của Vercel (vùng chạy đã cấu hình trên Dashboard, không cần `vercel.json`).
3. Chờ Vercel build & deploy xong.

## 3. Kiểm tra bản đang chạy & chạy test trên link thật (PowerShell)
- **Kiểm tra commit & env đang chạy**:
  ```powershell
  (Invoke-RestMethod "https://x4-guardian-ai.vercel.app/api/health?deep=1") | ConvertTo-Json -Depth 4
  ```
  Đối chiếu trường `commit` (7 ký tự đầu của Git SHA) và `env: "production"`, `supabase_ok: true`, `llm_ok: true`.

- **Chạy Smoke Test (không reset dữ liệu)**:
  ```powershell
  $env:BASE_URL="https://x4-guardian-ai.vercel.app"
  node scripts/smoke-live.mjs
  ```

- **Chạy E2E toàn luồng (có reset dữ liệu demo)**:
  ```powershell
  $env:BASE_URL="https://x4-guardian-ai.vercel.app"
  $env:RESET_KEY="<giá-trị-RESET_KEY>"
  node scripts/e2e-demo.mjs
  ```
