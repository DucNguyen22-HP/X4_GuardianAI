# Guardian AI

Lá chắn giao dịch đồng hành (cuộc thi Imagine the Future Workspace).

## Chạy local
```
cp .env.example .env.local
npm install
npm run dev
```
Không có Supabase vẫn chạy được (dữ liệu trong bộ nhớ tạm, mất khi restart). Muốn lưu thật: tạo project Supabase, chạy `supabase/schema.sql`, điền env.

## Luồng miễn dịch cộng đồng
1. Khi **Người dùng A** (`user_a`) chuyển tiền tới một STK/SĐT mới kèm dấu hiệu rủi ro (`verdict: "review"`), giao dịch được giữ ở trạng thái `pending` để chạy phân tích AI (`/api/analyze`), hỏi phản biện (`/api/verify`) và chờ **Giám hộ** (`guardian_a`) xác nhận.
2. **Tác tử ma sát nhận thức (Cognitive Friction Agent — `/api/verify`)**: dựa trên `transcript`, `scam_type`, `evidence_quotes`, `risk_score` và lý do sàng lọc Tầng 1, tác tử đặt tối đa 3 câu hỏi ngắn, giọng bình tĩnh cho người lớn tuổi để đánh vào lỗ hổng logic của kịch bản (giữ bí mật, chuyển vào tài khoản cá nhân, chưa gọi lại số chính thức). Nếu người dùng không chắc, tác tử chuyển sang câu hỏi Có/Không đơn giản; cuối cùng chấm `final_risk` (0–100) hỗ trợ Giám hộ mà không tự ý chặn giao dịch.
3. Khi Giám hộ bấm **Chặn** (`POST /api/transactions/[id]/decision` với `decision: "block"`), hệ thống chuyển giao dịch sang `blocked`, tự động lập hồ sơ chứng cứ (`dossiers`) và đưa STK/SĐT người nhận vào `blacklist` với `source: "community"`.
4. Ngay sau đó, nếu **Người dùng B** (`user_b`) thử chuyển tiền tới cùng STK/SĐT đó (`/api/screen` hoặc `/api/transactions`), Tầng 1 chặn ngay lập tức (`verdict: "block"`, `rule_hits: ["BLACKLIST_ACCOUNT"]`, `blacklist_source: "community"`) mà không cần gọi lại AI. Ngoài ra, ở Tầng 2 (`/api/analyze`), hệ thống còn so khớp kịch bản cuộc gọi/tin nhắn với kho kịch bản đã bị Giám hộ chặn trước đó bằng **vector n-gram từ** (unigram + bigram, hashing trick, cosine similarity) để nhận diện biến thể lừa đảo tương tự ngay cả khi kẻ gian đổi sang STK khác; chỉ kích hoạt nâng điểm (`>= 80`) khi độ giống `>= 0.42` kèm `risk_score` AI cơ sở `>= 30` hoặc độ giống mạnh `>= 0.60` để tránh báo nhầm hội thoại lành mạnh.
5. Dùng `POST /api/reset-demo` (kèm header `x-reset-key`) để xóa hồ sơ, giao dịch phát sinh và blacklist cộng đồng (giữ nguyên blacklist `seed`) khi cần demo lại từ đầu.

## Công nghệ
- Next.js 14, TypeScript, Supabase (Postgres, Realtime, pgvector).
- **Tầng AI (STT & phân tích kịch bản)**: Hỗ trợ tách riêng provider cho Chat (`LLM_PROVIDER`, chuỗi dự phòng `LLM_PROVIDER_CHAIN` hỗ trợ cú pháp `"provider"` hoặc `"provider:model"`, vd `groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,openrouter`) và STT (`STT_PROVIDER`, chuỗi dự phòng `STT_PROVIDER_CHAIN` mặc định `groq,gemini`).
  - **Cache phân tích (`analysis_cache`)**: Chỉ lưu kết quả **AI thật** cho cùng transcript đầu vào (đã chuẩn hóa khoảng trắng/chữ thường + `ANALYZE_PROMPT_VERSION`), **không** cache kết quả `fallback`; `POST /api/reset-demo` không xóa bảng cache này. Hỗ trợ `no_cache: true` để đo AI thật.
  - **Groq** (khuyến nghị): Chat dùng `openai/gpt-oss-120b` (ghi đè qua `GROQ_MODEL`), STT dùng `whisper-large-v3` (ghi đè qua `GROQ_STT_MODEL`, hỗ trợ `mp3`, `wav`, `ogg`, `flac`, `m4a`, `mp4`, `webm`).
  - **Gemini**: `gemini-2.5-flash` (`GEMINI_MODEL`) cho cả chat và inline audio STT (`mp3`, `wav`, `ogg`, `flac`, `aac`).
  - **OpenRouter** (`OPENROUTER_MODEL`) và **OpenAI** (`gpt-4o-mini` + `whisper-1`).
- *Lưu ý*: Bản miễn phí của Gemini API và các model `:free` trên OpenRouter có giới hạn tốc độ (rate limit) và nhà cung cấp model miễn phí có thể lưu prompt/dữ liệu để cải thiện dịch vụ — không gửi thông tin cá nhân thật khi chạy bản `:free`, và cần giãn cách giữa các request khi đánh giá hàng loạt.

## Đánh giá Tầng 2 (`/api/analyze` & STT)
- **Ngày đo**: 2026-12-02 | **Provider chính**: `groq` | **Chat Model**: `openai/gpt-oss-120b` | **STT Model**: `whisper-large-v3`
- **STT (`scripts/eval-stt.mjs`, 10 file `data/audio/*.mp3`)**: Thành công `10/10`, WER trung bình **`3.2%`**, độ trễ trung bình (STT + Analyze) `6300 ms` (chi tiết trong [docs/eval-stt.md](docs/eval-stt.md)).
- **Bộ chỉnh (`data/scenarios`, 10 kịch bản)**: Tỷ lệ phát hiện `scam >= 70` tăng từ `0/8 (0.0%)` (baseline) lên **`6/8 (75.0%)`**, báo nhầm `0/2 (0.0%)`, `scam_type` đúng `10/10 (100.0%)` (chi tiết trong [docs/eval-results.md](docs/eval-results.md) và công thức trong [docs/scoring.md](docs/scoring.md)).
- **Bộ giữ lại (`data/holdout`, 6 kịch bản mới, đo 1 lần)**: Tỷ lệ phát hiện **`3/4 (75.0%)`**, báo nhầm **`0/2 (0.0%)`**, `scam_type` đúng `5/6 (83.3%)`, độ trễ trung bình `5273 ms`.

## Tài sản có sẵn / thư viện / công cụ AI (khai báo)
- Thư viện OSS: next, react, @supabase/supabase-js
- Công cụ AI dùng khi phát triển: Claude (hỗ trợ sinh khung mã và thiết kế), Gemini / Antigravity (hỗ trợ tích hợp tầng AI và kiểm thử)
- Dữ liệu: kịch bản cuộc gọi/tin nhắn trong `data/scenarios/` và âm thanh TTS trong `data/audio/` là dữ liệu hoàn toàn tổng hợp, không chứa thông tin cá nhân thật
- Không dùng template/boilerplate có sẵn ngoài `create-next-app`-style tối thiểu
