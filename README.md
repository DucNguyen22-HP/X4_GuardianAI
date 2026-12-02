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
4. Ngay sau đó, nếu **Người dùng B** (`user_b`) thử chuyển tiền tới cùng STK/SĐT đó (`/api/screen` hoặc `/api/transactions`), Tầng 1 chặn ngay lập tức (`verdict: "block"`, `rule_hits: ["BLACKLIST_ACCOUNT"]`, `blacklist_source: "community"`) mà không cần gọi lại AI.
5. Dùng `POST /api/reset-demo` (kèm header `x-reset-key`) để xóa hồ sơ, giao dịch phát sinh và blacklist cộng đồng (giữ nguyên blacklist `seed`) khi cần demo lại từ đầu.

## Công nghệ
- Next.js 14, TypeScript, Supabase (Postgres, Realtime, pgvector).
- **Tầng AI (STT & phân tích kịch bản)**: mặc định dùng **Gemini** (`gemini-2.5-flash` qua Google Generative Language API cho cả chuyển giọng nói thành văn bản và chấm điểm 4 tín hiệu thao túng tâm lý). Có thể chuyển đổi provider qua biến môi trường `LLM_PROVIDER`: **OpenRouter** (`baidu/ernie-5.5-flash-preview:free` mặc định cho dev, hoặc `google/gemini-2.5-flash` khi có credit; STT dùng `input_audio` nếu model hỗ trợ), **OpenAI** (`gpt-4o-mini` + `whisper-1`) hoặc **Groq** (`llama-3.3-70b-versatile` + `whisper-large-v3`).
- *Lưu ý*: Bản miễn phí của Gemini API và các model `:free` trên OpenRouter có giới hạn tốc độ (rate limit) và nhà cung cấp model miễn phí có thể lưu prompt/dữ liệu để cải thiện dịch vụ — không gửi thông tin cá nhân thật khi chạy bản `:free`, và cần giãn cách giữa các request khi đánh giá hàng loạt.

## Tài sản có sẵn / thư viện / công cụ AI (khai báo)
- Thư viện OSS: next, react, @supabase/supabase-js
- Công cụ AI dùng khi phát triển: Claude (hỗ trợ sinh khung mã và thiết kế), Gemini / Antigravity (hỗ trợ tích hợp tầng AI và kiểm thử)
- Dữ liệu: kịch bản cuộc gọi/tin nhắn trong `data/scenarios/` và âm thanh TTS trong `data/audio/` là dữ liệu hoàn toàn tổng hợp, không chứa thông tin cá nhân thật
- Không dùng template/boilerplate có sẵn ngoài `create-next-app`-style tối thiểu
