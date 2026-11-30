# Guardian AI

Lá chắn giao dịch đồng hành (cuộc thi Imagine the Future Workspace).

## Chạy local
```
cp .env.example .env.local
npm install
npm run dev
```
Không có Supabase vẫn chạy được (dữ liệu trong bộ nhớ tạm, mất khi restart). Muốn lưu thật: tạo project Supabase, chạy `supabase/schema.sql`, điền env.

## Công nghệ
- Next.js 14, TypeScript, Supabase (Postgres, Realtime, pgvector).
- **Tầng AI (STT & phân tích kịch bản)**: mặc định dùng **Gemini** (`gemini-2.5-flash` qua Google Generative Language API cho cả chuyển giọng nói thành văn bản và chấm điểm 4 tín hiệu thao túng tâm lý). Có thể chuyển đổi provider sang **OpenAI** (`gpt-4o-mini` + `whisper-1`) hoặc **Groq** (`llama-3.3-70b-versatile` + `whisper-large-v3`) qua biến môi trường `LLM_PROVIDER`.
- *Lưu ý*: Bản miễn phí của Gemini API có giới hạn tốc độ (rate limit theo phút/ngày); khi chạy đánh giá hàng loạt cần giãn cách giữa các request.

## Tài sản có sẵn / thư viện / công cụ AI (khai báo)
- Thư viện OSS: next, react, @supabase/supabase-js
- Công cụ AI dùng khi phát triển: Claude (hỗ trợ sinh khung mã và thiết kế), Gemini / Antigravity (hỗ trợ tích hợp tầng AI và kiểm thử)
- Dữ liệu: kịch bản cuộc gọi/tin nhắn trong `data/scenarios/` và âm thanh TTS trong `data/audio/` là dữ liệu hoàn toàn tổng hợp, không chứa thông tin cá nhân thật
- Không dùng template/boilerplate có sẵn ngoài `create-next-app`-style tối thiểu
