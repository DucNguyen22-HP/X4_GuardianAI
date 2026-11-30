# API Contract (A ↔ B)

Kiểu TypeScript đầy đủ: `lib/types.ts`. Tất cả `POST` (trừ `/api/health` là `GET`), body JSON, trả JSON. Lỗi: `{ "error": "..." }` + HTTP 4xx/5xx.
Trường `mock: true` = đang trả dữ liệu cứng (A sẽ bỏ dần từ 30/11, schema không đổi).

| Endpoint | Trạng thái 30/11 |
|---|---|
| POST /api/screen     | **LOGIC THẬT** |
| POST /api/analyze    | **AI THẬT** (Gemini STT + LLM, hỗ trợ `fallback`) |
| POST /api/verify     | mock hỏi 3 câu cố định (1/12 làm thật) |
| POST /api/dossier    | mock hồ sơ, **nhưng thật sự đẩy STK vào blacklist** |
| POST /api/reset-demo | **LOGIC THẬT** — yêu cầu header `x-reset-key` |
| GET  /api/health     | **LOGIC THẬT** — kiểm tra cấu hình LLM & Supabase |

## /api/screen (Tầng 1)
Request: `{ "user_id":"user_a", "recipient_account":"9704000011112222", "amount":15000000, "recipient_phone":"...", "hour": 2 }`
Response: `{ "verdict":"allow|block|review", "reasons":["..."], "rule_hits":["BLACKLIST_ACCOUNT"], "balance":20000000, "ratio":0.75 }`
- `block`  → hiện màn chặn ngay (STK trong blacklist). Không cần gọi /analyze.
- `review` → ≥2 rule hành vi kích hoạt → chuyển sang Pending, cho nghe/ghi âm rồi gọi /analyze.
- `allow`  → cho chuyển.

Case để B test UI:
| Case | Input | Kết quả |
|---|---|---|
| Blacklist | account `9704000011112222` | block |
| Chuyển bình thường | user_a, account `0011223344`, 500000 | allow |
| Nghi ngờ | user_a, account `1234567890`, 18000000 | review (HIGH_RATIO + NEW_RECIPIENT) |
| Miễn dịch | gọi /dossier với `{"account":"1111222233"}` rồi /screen với account đó | block, source=community |

Tài khoản: user_a (20tr), user_b (15tr), guardian_a.

## /api/analyze (Tầng 2 — AI thật)
- Request: `{ "text"?: string, "audio_base64"?: string, "mime"?: string, "sample_id"?: string }`
  - Cung cấp ít nhất 1 trong `text`, `audio_base64`, `sample_id` (thiếu cả 3 trả về `400`).
  - Giới hạn: audio tối đa ~10MB, transcript tối đa ~5000 ký tự.
  - `sample_id`: lấy transcript từ `data/scenarios/<sample_id>.json`.
  - Audio hỗ trợ (Gemini): `audio/mp3` (`audio/mpeg`), `audio/wav`, `audio/ogg`, `audio/flac`, `audio/aac`. Định dạng không hỗ trợ (như `audio/webm` từ mic trình duyệt) trả `400` với `code: "UNSUPPORTED_AUDIO"`.
- Response (`AnalyzeResponse`):
  `{ "transcript": "...", "risk_score": 0..100, "signals": { "urgency": 0..25, "legal_threat": 0..25, "isolation": 0..25, "transfer_demand": 0..25 }, "evidence_quotes": ["..."], "scam_type": "...", "fallback"?: true }`
  - `risk_score` được server tính từ tổng 4 tín hiệu sau khi clamp về `[0, 25]`.
  - `evidence_quotes`: tối đa 4 câu trích nguyên văn có trong `transcript`.
  - Nếu AI/STT lỗi hoặc timeout và request có `sample_id`, server trả kết quả dự phòng từ `data/fallback/<sample_id>.json` kèm `"fallback": true`; nếu không có `sample_id` trả về `502`.

## /api/reset-demo (Test & Chấm thi)
Khôi phục dữ liệu các bảng `blacklist`, `transactions`, `dossiers` về trạng thái seed ban đầu (hỗ trợ cả chế độ Supabase Postgres lẫn in-memory fallback).
- Request: `POST /api/reset-demo` (không cần body). Bắt buộc gửi header `x-reset-key` khớp với `RESET_KEY` (hoặc `RESET_SECRET_KEY`). Thiếu, sai hoặc chưa cấu hình trả về `401` `{ "error": "unauthorized" }`.
- Response: `{ "ok": true, "mode": "memory" | "supabase", "reset": { "blacklist": 3, "transactions": 2, "dossiers": 0 } }`

## /api/health
- Request: `GET /api/health` (tùy chọn `?deep=1` để gọi thử LLM)
- Response: `{ "ok": true, "provider": "gemini" | "openai" | "groq" | "openrouter", "model": "...", "llm_configured": boolean, "supabase": boolean, "supabase_ok": boolean, "supabase_fallback_active": boolean, "llm_ok"?: boolean }`
