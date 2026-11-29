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
Next.js 14, TypeScript, Supabase (Postgres, Realtime, pgvector). Tầng AI (Whisper, LLM): bổ sung 30/11.

## Tài sản có sẵn / thư viện / công cụ AI (khai báo)
- Thư viện OSS: next, react, @supabase/supabase-js
- Công cụ AI dùng khi phát triển: Claude (hỗ trợ sinh khung mã và thiết kế)
- Dữ liệu: hoàn toàn tổng hợp, không có dữ liệu cá nhân thật
- Không dùng template/boilerplate có sẵn ngoài `create-next-app`-style tối thiểu
