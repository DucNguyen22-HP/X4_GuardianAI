# API Contract (A ↔ B)

Kiểu TypeScript đầy đủ: `lib/types.ts`. Tất cả `POST`, body JSON, trả JSON. Lỗi: `{ "error": "..." }` + HTTP 4xx.
Trường `mock: true` = đang trả dữ liệu cứng (A sẽ bỏ dần từ 30/11, schema không đổi).

| Endpoint | Trạng thái 29/11 |
|---|---|
| POST /api/screen     | **LOGIC THẬT** |
| POST /api/analyze    | mock (30/11 làm thật) |
| POST /api/verify     | mock hỏi 3 câu cố định (1/12 làm thật) |
| POST /api/dossier    | mock hồ sơ, **nhưng thật sự đẩy STK vào blacklist** |
| POST /api/reset-demo | **LOGIC THẬT** — khôi phục dữ liệu seed (`blacklist`, `transactions`, `dossiers`) |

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

## /api/reset-demo (Test & Chấm thi)
Khôi phục dữ liệu các bảng `blacklist`, `transactions`, `dossiers` về trạng thái seed ban đầu (hỗ trợ cả chế độ Supabase Postgres lẫn in-memory fallback).
- Request: `POST /api/reset-demo` (không cần body; nếu server cấu hình `RESET_SECRET_KEY`, bắt buộc gửi header `x-reset-key: <RESET_SECRET_KEY>`, sai/thiếu trả về `401 Unauthorized`).
- Response: `{ "ok": true, "mode": "memory" | "supabase", "reset": { "blacklist": 3, "transactions": 2, "dossiers": 0 } }`
