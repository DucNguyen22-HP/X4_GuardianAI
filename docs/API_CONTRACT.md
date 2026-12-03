# API Contract — Guardian AI (A ↔ B)

Tài liệu nguồn cho Backend (các khối triển khai tiếp theo) và Frontend.  
Kiểu TypeScript chuẩn nằm trong [`lib/types.ts`](../lib/types.ts).

- Tất cả request/response dùng JSON (`Content-Type: application/json`).
- Mọi lỗi trả về dạng `{ "error": "..." }` (tiếng Việt, trừ `/api/reset-demo` trả `"unauthorized"` khi sai key) kèm HTTP status `4xx`/`5xx`.
- Trường `mock: true` đánh dấu endpoint đang trả dữ liệu giả lập (STUB); khi chuyển sang logic thật, schema giữ nguyên và bỏ `mock`.

---

## 1. Bảng tổng hợp Endpoint

| Method | Endpoint | Trạng thái | Mục đích |
|---|---|---|---|
| `POST` | `/api/screen` | **THẬT** | Sàng lọc rủi ro Tầng 1 (blacklist + rule hành vi) |
| `POST` | `/api/transactions` | **THẬT** | Tạo giao dịch mới (server tự chạy lại logic `screen`, lưu DB, trừ số dư nếu `allow`) |
| `GET` | `/api/transactions/[id]` | **THẬT** | Lấy chi tiết/trạng thái một giao dịch từ DB |
| `POST` | `/api/analyze` | **THẬT** | Phân tích lời nói/văn bản Tầng 2 (Gemini STT + LLM, có `fallback`) |
| `POST` | `/api/verify` | **THẬT** | Tác tử hỏi phản biện 3 vòng bằng LLM (có `fallback`, lưu `qa_history` & `final_risk`) |
| `GET` | `/api/guardian/pending` | **THẬT** | Danh sách giao dịch chờ/đã xử lý cho màn hình Giám hộ (kèm `user_display_name?`) |
| `POST` | `/api/transactions/[id]/decision` | **THẬT** | Giám hộ quyết định `block` hoặc `allow` giao dịch (trừ số dư khi `allow`) |
| `GET` | `/api/wallet` | **THẬT** | Thông tin ví giả lập (số dư + tối đa 10 giao dịch gần nhất) |
| `GET` | `/api/dossier` | **THẬT** | Lấy hồ sơ chứng cứ đã lưu theo `transaction_id` (`404` nếu chưa có) |
| `POST` | `/api/dossier` | **THẬT** | Tạo hồ sơ chứng cứ (idempotent, chỉ cho giao dịch `blocked`) & đẩy STK/SĐT vào blacklist cộng đồng |
| `GET` | `/api/dossiers` | **THẬT** | Danh sách hồ sơ chứng cứ đã lưu có phân trang cursor theo `guardian_id` hoặc `user_id` |
| `POST` | `/api/reset-demo` | **THẬT** | Reset dữ liệu demo về seed ban đầu (cần header `x-reset-key`) |
| `GET` | `/api/health` | **THẬT** | Kiểm tra trạng thái LLM & Supabase (hỗ trợ `?deep=1`) |

---

## 2. Quy tắc nghiệp vụ & Luồng hệ thống

1. **Server tự chạy lại logic `screen` khi tạo giao dịch (`POST /api/transactions`)**:  
   Frontend có thể gọi `POST /api/screen` để xem trước cảnh báo, nhưng khi bấm xác nhận tạo giao dịch (`POST /api/transactions`), server **luôn tự chạy lại** logic sàng lọc (`screen`) từ dữ liệu nguồn (ví, lịch sử giao dịch, blacklist) để chống giả mạo từ client.
2. **AI không tự chặn — Giám hộ quyết định**:  
   - Nếu STK/SĐT đã nằm trong `blacklist`, `screen` trả `verdict: "block"` ngay lập tức (giao dịch bị chặn ở Tầng 1).
   - Nếu kích hoạt quy tắc nghi ngờ (`verdict: "review"`), giao dịch ở trạng thái `pending` để người dùng thực hiện Tầng 2 (`/api/analyze` + `/api/verify`). **AI chỉ chấm điểm rủi ro (`risk_score`, `final_risk`) và trích xuất bằng chứng**, tuyệt đối không tự ý chặn hay trừ tiền; **Giám hộ** là người ra quyết định cuối cùng qua `POST /api/transactions/[id]/decision`.
3. **Quyết định `block` tự tạo hồ sơ & đưa STK vào blacklist cộng đồng**:  
   Khi Giám hộ chọn `decision: "block"`, server chuyển `status` giao dịch thành `"blocked"`, tự động tạo hồ sơ chứng cứ (`dossier`) và thêm STK (cũng như SĐT nếu có) vào bảng `blacklist` với `source: "community"` để bảo vệ các người dùng khác (hiệu ứng miễn dịch cộng đồng).
4. **Đồng bộ trạng thái bằng Polling 2–3 giây**:  
   - Màn hình Giám hộ (`/guardian`) poll `GET /api/guardian/pending?guardian_id=guardian_a&status=pending` mỗi **2–3 giây** để nhận giao dịch `pending` mới.
   - Màn hình chờ của người dùng (`/transfer` hoặc `/intervention`) poll `GET /api/transactions/[id]` mỗi **2–3 giây** để cập nhật khi Giám hộ đã ra quyết định (`blocked` hoặc `completed`).

---

## 3. Quy ước trạng thái giao dịch (`TxStatus`)

| `status` | Ý nghĩa | Khi nào xảy ra |
|---|---|---|
| `"pending"` | Đang giữ chờ Giám hộ | Giao dịch có `verdict: "review"`, đang trong quá trình phân tích/xác minh hoặc chờ Giám hộ quyết định |
| `"blocked"` | Đã bị chặn | Bị chặn ngay từ Tầng 1 (`blacklist`) hoặc Giám hộ chọn `decision: "block"` |
| `"completed"` | Đã chuyển (ví giả lập) | Giao dịch an toàn (`verdict: "allow"`) hoặc Giám hộ chọn `decision: "allow"` (ví giả lập trừ/cập nhật số dư) |

---

## 4. Mã lỗi HTTP & Ý nghĩa

Mọi lỗi đều trả JSON `{ "error": "<Thông báo tiếng Việt>" }` (có thể kèm `code` nếu cần phân biệt).

| HTTP Status | Ý nghĩa | Trường hợp thường gặp |
|---|---|---|
| `400` Bad Request | Dữ liệu gửi lên thiếu hoặc sai định dạng | JSON lỗi, thiếu `user_id`/`recipient_account`/`guardian_id`/`transaction_id`, `amount <= 0`, `hour` ngoài `0..23`, `decision` không phải `block`/`allow`, `audio/webm` không hỗ trợ (`code: "UNSUPPORTED_AUDIO"`) |
| `403` Forbidden | Không có quyền thực hiện thao tác | `guardian_id` không phải người giám hộ được liên kết với `user_id` của giao dịch |
| `404` Not Found | Không tìm thấy tài nguyên | `transaction_id`, `user_id`, hoặc `dossier` không tồn tại trong hệ thống |
| `409` Conflict | Xung đột trạng thái nghiệp vụ | Giao dịch đã được xử lý trước đó (`status` đã là `blocked` hoặc `completed`, không thể ra quyết định lại) |
| `502` Bad Gateway | Lỗi dịch vụ AI/STT bên ngoài | Gọi Gemini/LLM hoặc STT thất bại/timeout (khi không có `fallback`) |

---

## 5. Chi tiết từng Endpoint (Request / Response JSON)

### 5.1. `POST /api/screen` (**THẬT**)
Sàng lọc rủi ro Tầng 1.

**Request:**
```json
{
  "user_id": "user_a",
  "recipient_account": "1234567890",
  "recipient_phone": "0901234567",
  "recipient_name": "NGUYEN VAN X",
  "amount": 18000000,
  "note": "Chuyển tiền xác minh",
  "hour": 2
}
```

**Response (`200`):**
```json
{
  "verdict": "review",
  "reasons": [
    "Tài khoản nhận chưa từng giao dịch trước đây",
    "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
  ],
  "rule_hits": ["NEW_RECIPIENT", "HIGH_RATIO"],
  "balance": 20000000,
  "ratio": 0.9
}
```
- `verdict`: `"allow"` | `"block"` | `"review"`.
- Case test nhanh: STK `9704000011112222` → `block`; `user_a` + `0011223344` + `500000` → `allow`; `user_a` + `1234567890` + `18000000` → `review`.

---

### 5.2. `POST /api/transactions` (**THẬT**)
Tạo giao dịch mới. Server tự chạy lại `screen`, kiểm tra số dư (`amount > balance` → `400 "Số dư không đủ"`), lưu bảng `transactions` và trừ số dư ví nếu `verdict === "allow"`.

**Request (`CreateTransactionRequest`):**
```json
{
  "user_id": "user_a",
  "recipient_account": "1234567890",
  "recipient_phone": "0901234567",
  "recipient_name": "NGUYEN VAN X",
  "amount": 18000000,
  "note": "Chuyển tiền xác minh tài khoản",
  "hour": 14
}
```

**Response (`201`, `CreateTransactionResponse`):**
```json
{
  "transaction": {
    "id": "tx-stub-001",
    "user_id": "user_a",
    "recipient_account": "1234567890",
    "recipient_phone": "0901234567",
    "recipient_name": "NGUYEN VAN X",
    "amount": 18000000,
    "note": "Chuyển tiền xác minh tài khoản",
    "status": "pending",
    "verdict": "review",
    "reasons": [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
    ],
    "qa_history": [],
    "guardian_id": "guardian_a",
    "created_at": "2026-12-01T10:00:00.000Z",
    "updated_at": "2026-12-01T10:00:00.000Z"
  },
  "screen": {
    "verdict": "review",
    "reasons": [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
    ],
    "rule_hits": ["NEW_RECIPIENT", "HIGH_RATIO"],
    "balance": 20000000,
    "ratio": 0.9
  },
  "mock": true
}
```

---

### 5.3. `GET /api/transactions/[id]` (**THẬT**)
Lấy chi tiết giao dịch theo `id` từ DB (trả `404` nếu không tồn tại; dùng để polling trạng thái sau khi tạo giao dịch).

**Request:** `GET /api/transactions/tx-stub-001`

**Response (`200`, `Transaction`):**
```json
{
  "id": "tx-stub-001",
  "user_id": "user_a",
  "recipient_account": "1234567890",
  "recipient_phone": "0901234567",
  "recipient_name": "NGUYEN VAN X",
  "amount": 18000000,
  "note": "Chuyển tiền xác minh tài khoản",
  "status": "pending",
  "verdict": "review",
  "reasons": [
    "Tài khoản nhận chưa từng giao dịch trước đây",
    "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
  ],
  "risk_score": 88,
  "scam_type": "Giả danh công an",
  "transcript": "Tôi là cán bộ điều tra, tài khoản của bác liên quan đường dây rửa tiền, cần chuyển tiền ngay và không được nói với ai.",
  "evidence_quotes": ["liên quan đường dây rửa tiền", "không được nói với ai"],
  "qa_history": [
    {
      "q": "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?",
      "a": "Có, họ dặn tuyệt đối không nói cho con cái biết."
    }
  ],
  "final_risk": 92,
  "guardian_id": "guardian_a",
  "created_at": "2026-12-01T10:00:00.000Z",
  "updated_at": "2026-12-01T10:01:00.000Z"
}
```

---

### 5.4. `POST /api/analyze` (**THẬT**)
Phân tích nội dung cuộc gọi/tin nhắn bằng Gemini/Groq STT + LLM. Kết quả AI thật được lưu vào `analysis_cache` (khóa SHA-256 theo transcript chuẩn hóa + phiên bản prompt; không cache kết quả `fallback`).

**Request (`AnalyzeRequest`):**
```json
{
  "transaction_id": "tx-stub-001",
  "sample_id": "SCAM-01",
  "no_cache": false,
  "no_match": false
}
```
- Cung cấp ít nhất 1 trong `text`, `audio_base64`, `sample_id` (thiếu cả 3 → `400`).
- `no_cache` (optional): đặt `true` để bỏ qua `analysis_cache` và ép gọi AI thật (dùng cho benchmark).
- `no_match` (optional): đặt `true` để bỏ qua bước so khớp với kho kịch bản cộng đồng (dùng khi đo AI cơ sở).
- Giới hạn: audio ≤ 10MB, transcript ≤ 5000 ký tự.
- Audio hỗ trợ:
  - **Groq STT** (`whisper-large-v3` / `whisper-large-v3-turbo`): `flac`, `mp3`, `mp4`, `mpeg`, `m4a`, `ogg`, `wav`, `webm` (`audio/webm` được hỗ trợ khi dùng Groq).
  - **Gemini STT**: `mp3`, `wav`, `ogg`, `flac`, `aac` (`audio/webm` trả `400` với `code: "UNSUPPORTED_AUDIO"` nếu không có provider hỗ trợ `webm` trong `STT_PROVIDER_CHAIN`).

**Response (`200`, `AnalyzeResponse`):**
```json
{
  "transcript": "Tôi là cán bộ điều tra...",
  "risk_score": 88,
  "signals": {
    "urgency": 22,
    "legal_threat": 24,
    "isolation": 22,
    "transfer_demand": 20
  },
  "evidence_quotes": ["liên quan đường dây rửa tiền", "không được nói với ai"],
  "scam_type": "Giả danh công an",
  "provider": "groq",
  "cached": false,
  "fallback": false,
  "similar_scenario": {
    "similarity": 0.68,
    "scam_type": "Giả danh công an",
    "matched_at": "2026-12-01T10:00:00.000Z",
    "matches": 1
  }
}
```
- `similar_scenario` (optional): chỉ xuất hiện khi so khớp với kho kịch bản cộng đồng (`status = "blocked"`, `guardian_decision = "block"`) đạt độ giống `>= 0.42` (không trả `transcript` hay thông tin người dùng của kịch bản khớp). Khi khớp, `risk_score = max(risk_score, 80)`.

---

### 5.5. `POST /api/verify` (**THẬT**)
Tác tử hỏi phản biện (Cognitive Friction Agent) đa vòng với người dùng, tối đa **3 vòng** (`max_rounds: 3`).

**Quy ước vòng hỏi & trạng thái:**
- Chỉ chấp nhận giao dịch đang ở trạng thái `"pending"` (`400` nếu thiếu `transaction_id`, `404` nếu không tìm thấy giao dịch, `409` nếu `status !== "pending"`).
- Server luôn đọc `qa_history` từ DB theo `transaction_id` (bỏ qua `history` trong body, chỉ giữ trường này để tương thích).
- **Không gửi `answer`**: nếu chưa có câu hỏi nào thì sinh câu đầu tiên và lưu `{ q, a: null }`; nếu đang có câu hỏi chưa trả lời (`a: null`) thì trả lại đúng câu đó (chống bấm hai lần).
- **Có `answer`** (giới hạn 500 ký tự): điền vào câu hỏi gần nhất có `a: null`, rồi sinh câu tiếp theo hoặc kết thúc. Tối đa 3 vòng hỏi cứng. Nếu người dùng trả lời không chắc/không biết, tác tử hỏi lại một câu Có/Không đơn giản.
- Khi `done: true`: tính `final_risk` (0–100) và lưu vào DB; **không tự đổi `status`** (Giám hộ quyết định). Gọi lại sau khi đã `done` sẽ trả về `done: true` cùng `final_risk` đã lưu.
- Nếu LLM lỗi hoặc quá 12 giây: dùng 3 câu hỏi cố định tiếng Việt và `final_risk` dựa trên `risk_score` hiện có (mặc định `60` nếu chưa phân tích), kèm `fallback: true`.

**Request (`VerifyRequest`):**
```json
{
  "transaction_id": "0a85fe07-f987-4db3-aec9-52a3b58047a3",
  "answer": "Có, họ dặn tuyệt đối không được nói với con cái."
}
```

**Response (`200`, `VerifyResponse` — đang hỏi):**
```json
{
  "done": false,
  "next_question": "Cơ quan công an thật có yêu cầu chuyển tiền vào tài khoản cá nhân để xác minh không? Bạn đã tự gọi lại số chính thức để kiểm tra chưa?",
  "round": 2,
  "max_rounds": 3
}
```
Khi hoàn tất (`done: true`):
```json
{
  "done": true,
  "final_risk": 95,
  "round": 3,
  "max_rounds": 3
}
```

---

### 5.6. `GET /api/guardian/pending` (**THẬT**)
Lấy danh sách giao dịch của các người dùng được liên kết trong `guardian_links` cho màn hình Giám hộ (dùng polling 2–3 giây). Mỗi item có thêm trường optional `user_display_name` lấy từ `wallets.display_name`. Nếu `guardian_id` chưa liên kết ai, trả `{ "items": [] }`.

**Request:** `GET /api/guardian/pending?guardian_id=guardian_a&status=pending`  
- `guardian_id` (bắt buộc, thiếu → `400`).
- `status`: `"pending"` (mặc định) hoặc `"all"`, sắp xếp mới nhất trước.

**Response (`200`, `GuardianPendingResponse`):**
```json
{
  "items": [
    {
      "id": "tx-stub-001",
      "user_id": "user_a",
      "user_display_name": "Bác Lan (người dùng cần bảo vệ)",
      "recipient_account": "1234567890",
      "recipient_phone": "0901234567",
      "recipient_name": "NGUYEN VAN X",
      "amount": 18000000,
      "note": "Chuyển tiền xác minh tài khoản",
      "status": "pending",
      "verdict": "review",
      "reasons": [
        "Tài khoản nhận chưa từng giao dịch trước đây",
        "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
      ],
      "risk_score": 88,
      "scam_type": "Giả danh công an",
      "evidence_quotes": ["liên quan đường dây rửa tiền", "không được nói với ai"],
      "qa_history": [
        { "q": "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?", "a": "Có" }
      ],
      "final_risk": 92,
      "guardian_id": "guardian_a",
      "created_at": "2026-12-01T10:00:00.000Z",
      "updated_at": "2026-12-01T10:01:00.000Z"
    }
  ],
  "mock": true
}
```

---

### 5.7. `POST /api/transactions/[id]/decision` (**THẬT**)
Giám hộ ra quyết định chặn (`block`) hoặc cho phép (`allow`) giao dịch đang `pending`. Cập nhật có điều kiện `WHERE id = ? AND status = 'pending'` để chống bấm đồng thời (`409` nếu đã xử lý hoặc không đủ số dư khi `allow`; `403` nếu `guardian_id` không liên kết với `user_id`; `404` nếu không tìm thấy giao dịch). Khi `block`, server tự động tạo hồ sơ (`dossier`) và đẩy STK/SĐT vào blacklist cộng đồng (nếu tạo hồ sơ lỗi, quyết định vẫn được ghi nhận và trả `dossier_error: true` để có thể tạo lại qua `POST /api/dossier`).

**Request (`GuardianDecisionRequest`):**
```json
{
  "guardian_id": "guardian_a",
  "decision": "block"
}
```

**Response (`200`, `GuardianDecisionResponse` — khi `decision: "block"`):**
```json
{
  "transaction": {
    "id": "tx-stub-001",
    "user_id": "user_a",
    "recipient_account": "1234567890",
    "recipient_phone": "0901234567",
    "recipient_name": "NGUYEN VAN X",
    "amount": 18000000,
    "status": "blocked",
    "verdict": "review",
    "reasons": [
      "Tài khoản nhận chưa từng giao dịch trước đây",
      "Số tiền chuyển chiếm tỷ lệ cao so với số dư hiện tại"
    ],
    "risk_score": 88,
    "scam_type": "Giả danh công an",
    "evidence_quotes": ["liên quan đường dây rửa tiền", "không được nói với ai"],
    "qa_history": [
      { "q": "Người gọi có yêu cầu bạn giữ bí mật, không nói với người thân không?", "a": "Có" }
    ],
    "final_risk": 92,
    "guardian_id": "guardian_a",
    "guardian_decision": "block",
    "guardian_decided_at": "2026-12-01T10:02:00.000Z",
    "created_at": "2026-12-01T10:00:00.000Z",
    "updated_at": "2026-12-01T10:02:00.000Z"
  },
  "dossier": {
    "id": "dos-stub-001",
    "transaction_id": "tx-stub-001",
    "risk_score": 92,
    "summary": "Giám hộ đã chặn giao dịch nghi ngờ giả danh công an và đưa STK vào blacklist cộng đồng.",
    "entities": {
      "account": "1234567890",
      "phone": "0901234567",
      "name": "NGUYEN VAN X",
      "amount": 18000000
    },
    "scam_type": "Giả danh công an",
    "evidence": ["liên quan đường dây rửa tiền", "không được nói với ai"],
    "blacklisted": true,
    "created_at": "2026-12-01T10:02:00.000Z",
    "mock": true
  },
  "mock": true
}
```
Khi `decision: "allow"`: `transaction.status` là `"completed"` và không có trường `dossier`.

---

### 5.8. `GET /api/wallet` (**THẬT**)
Lấy thông tin ví giả lập và tối đa 10 giao dịch gần nhất từ DB (trả `404` nếu không tìm thấy `user_id`).

**Request:** `GET /api/wallet?user_id=user_a`

**Response (`200`, `WalletResponse`):**
```json
{
  "user_id": "user_a",
  "display_name": "Bác Lan (người dùng cần bảo vệ)",
  "balance": 20000000,
  "recent": [
    {
      "id": "tx-stub-000",
      "user_id": "user_a",
      "recipient_account": "0011223344",
      "recipient_name": "TRAN THI HOA",
      "amount": 500000,
      "note": "Tiền chợ tuần",
      "status": "completed",
      "verdict": "allow",
      "reasons": [],
      "qa_history": [],
      "created_at": "2026-12-01T09:00:00.000Z",
      "updated_at": "2026-12-01T09:00:00.000Z"
    }
  ],
  "mock": true
}
```

---

### 5.9. `GET /api/dossier` (**THẬT**) & `POST /api/dossier` (**THẬT**)

#### `GET /api/dossier?transaction_id=...`
Trả hồ sơ đã lưu (`400` nếu thiếu `transaction_id`, `404` nếu chưa có hồ sơ).

#### `POST /api/dossier`
Chỉ chấp nhận `{ "transaction_id": "..." }` (`400` nếu thiếu hoặc sai định dạng, `404` nếu không thấy giao dịch, `409` nếu giao dịch chưa ở trạng thái `"blocked"`). Tạo hồ sơ idempotent (nếu đã có sẽ trả lại bản cũ) và thêm STK/SĐT vào `blacklist` với `source: "community"`. Hồ sơ trả về ngay với `summary` mẫu (`summary_source: "template"`) và được nâng cấp `summary` bằng AI ở nền (`summary_source: "ai"`, tối đa 6 giây).

**Request (`DossierRequest`):**
```json
{
  "transaction_id": "0a85fe07-f987-4db3-aec9-52a3b58047a3"
}
```
**Response (`200`, `DossierResponse`):**
```json
{
  "id": "dos-uuid",
  "transaction_id": "0a85fe07-f987-4db3-aec9-52a3b58047a3",
  "risk_score": 92,
  "summary": "Giao dịch chuyển 18.000.000 VND tới tài khoản 1234567890 đã bị Giám hộ chặn...",
  "summary_source": "template",
  "entities": {
    "account": "1234567890",
    "phone": "0901234567",
    "name": "NGUYEN VAN X",
    "amount": 18000000
  },
  "scam_type": "Giả danh công an",
  "evidence": ["liên quan đường dây rửa tiền", "không được nói với ai"],
  "blacklisted": true,
  "created_at": "2026-12-01T10:02:00.000Z"
}
```

---

### 5.10. `GET /api/dossiers` (**THẬT**)
Lấy danh sách hồ sơ chứng cứ đã lưu trong bảng `dossiers`, sắp xếp theo `created_at DESC, id DESC`, hỗ trợ phân trang bằng cursor cho trang danh sách (listing) của Frontend.

**Query Parameters:**
- `guardian_id` hoặc `user_id` (**bắt buộc đúng một trong hai**; thiếu cả hai hoặc truyền cả hai → `400`).
  - `guardian_id`: chỉ trả hồ sơ của các giao dịch thuộc người dùng được liên kết qua `guardian_links`. Nếu `guardian_id` chưa liên kết người dùng nào, trả danh sách rỗng (`200`, giống `/api/guardian/pending`).
  - `user_id`: chỉ trả hồ sơ của các giao dịch thuộc chính `user_id` đó.
  - Không trả thông tin định danh của người dùng khác và không trả `transcript`.
- `limit` (tùy chọn): số nguyên dương từ `1` đến `50`, mặc định `20`. Nếu vượt `50`, server tự cắt về `50`. Giá trị không hợp lệ (`0`, âm, chữ, số thập phân) → `400`.
- `cursor` (tùy chọn): chuỗi `base64url` mã hóa `{ created_at, id }` của phần tử cuối trang trước (lấy từ `next_cursor`). Cursor sai định dạng hoặc không giải mã được → `400`.

**Quy ước trường:**
- `entities`: chỉ gồm `{ account, phone?, name?, amount }` (đã lọc bỏ mọi khóa nội bộ bắt đầu bằng `_`).
- `risk_score`: lấy từ `final_risk ?? risk_score` của giao dịch tương ứng (nếu có).
- `blacklisted`: luôn là `true` đối với mọi hồ sơ đã lưu.

**Request mẫu:** `GET /api/dossiers?guardian_id=guardian_a&limit=20`

**Response (`200`, `DossierListResponse` — có dữ liệu):**
```json
{
  "items": [
    {
      "id": "dos-uuid-001",
      "transaction_id": "0a85fe07-f987-4db3-aec9-52a3b58047a3",
      "entities": {
        "account": "1234567890",
        "phone": "0901234567",
        "name": "NGUYEN VAN X",
        "amount": 18000000
      },
      "scam_type": "Giả danh công an",
      "risk_score": 92,
      "blacklisted": true,
      "summary": "Giao dịch chuyển 18.000.000 VND tới tài khoản 1234567890 đã bị Giám hộ chặn...",
      "summary_source": "template",
      "evidence": ["liên quan đường dây rửa tiền", "không được nói với ai"],
      "created_at": "2026-12-01T10:02:00.000Z"
    }
  ],
  "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMi0wMVQxMDowMjowMC4wMDBaIiwiaWQiOiJkb3MtdXVpZC0wMDEifQ",
  "has_more": true
}
```

**Response (`200`, `DossierListResponse` — danh sách rỗng):**
```json
{
  "items": [],
  "next_cursor": null,
  "has_more": false
}
```

**Mã lỗi:**
- `400` Bad Request: thiếu cả `guardian_id` và `user_id`, truyền cả hai, `limit` không hợp lệ, hoặc `cursor` sai/không giải mã được.
- `502` Bad Gateway: lỗi truy vấn Supabase (`{ "error": "..." }`).

---

### 5.11. `POST /api/reset-demo` (**THẬT**)
Xóa `dossiers`, `transactions`, `blacklist` có `source != "seed"`; đặt lại số dư `wallets` (`user_a`, `user_b`, `guardian_a`) và seed lại 2 giao dịch `completed` ban đầu (không xóa `blacklist` seed, `wallets`, `guardian_links`).
- Bắt buộc header `x-reset-key` khớp `RESET_KEY` (hoặc `RESET_SECRET_KEY`). Sai/thiếu trả `401` `{ "error": "unauthorized" }`.
- **Response (`200`):** `{ "ok": true, "mode": "memory" | "supabase", "reset": { "dossiers": 0, "transactions_deleted": 2, "transactions": 2, "blacklist_deleted": 0, "wallets": 3 } }`.

---

### 5.12. `GET /api/health` (**THẬT**)
Kiểm tra cấu hình LLM/STT & Supabase (tùy chọn `?deep=1` để gọi thử chuỗi LLM và liệt kê `llm_chain`, `stt_chain`, `configured_providers` mà không lộ key).
- **Response (`200`):** `{ "ok": true, "commit"?: string, "env"?: string, "provider": "gemini" | "openai" | "groq" | "openrouter", "model": "...", "stt_provider": "...", "stt_model": "...", "llm_configured": boolean, "supabase": boolean, "supabase_ok": boolean, "supabase_fallback_active": boolean, "llm_ok"?: boolean, "deep_provider"?: string, "deep_model"?: string, "llm_chain"?: string[], "stt_chain"?: string[], "configured_providers"?: Record<string, boolean> }`.
