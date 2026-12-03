# X4_GuardianAI — Lá Chắn Giao Dịch Đồng Hành

- **Mã đội thi:** `TD26-VG47M8`
- **Tên sản phẩm:** **X4_GuardianAI**
- **Chủ đề dự thi:** Chống lừa đảo & Trợ lý AI (bảo vệ giao dịch tài chính thời gian thực)

---

## 1. Tổng quan sản phẩm

**X4_GuardianAI** là trợ lý AI bảo vệ giao dịch tài chính thời gian thực, được thiết kế để ngăn chặn lừa đảo chuyển khoản trước khi tiền rời khỏi tài khoản.

### Đối tượng người dùng
- **Người dùng cá nhân** (đặc biệt là người cao tuổi, người ít tiếp xúc công nghệ): Dễ bị kẻ gian thao túng tâm lý qua cuộc gọi giả danh công an, ngân hàng, người thân hoặc dẫn dụ chuyển tiền khẩn cấp.
- **Người giám hộ** (người thân trong gia đình): Đồng hành theo dõi, nhận cảnh báo và phê duyệt/chặn các giao dịch có dấu hiệu rủi ro cao.

### Luồng hoạt động 3 lớp
1. **Lớp 1 — Đánh giá rủi ro hành vi giao dịch (`/api/screen`, `/api/transactions`)**:
   Sàng lọc thông tin giao dịch theo quy tắc hành vi (số tiền bất thường, tài khoản nhận mới, dấu hiệu khẩn cấp) và danh sách đen cộng đồng (`blacklist`). Nếu tài khoản nhận nằm trong danh sách đen, giao dịch bị chặn ngay lập tức; nếu có dấu hiệu nghi ngờ (`review`), giao dịch được tạm giữ ở trạng thái `pending` để phân tích sâu.
2. **Lớp 2 — Đối thoại phản biện AI đa vòng & Nhập liệu giọng nói (`/api/analyze`, `/api/verify`)**:
   - Hỗ trợ người dùng nhập hoặc ghi âm nội dung cuộc gọi/tin nhắn (chuyển giọng nói thành văn bản qua STT) để AI phân tích kịch bản lừa đảo và so khớp với kho kịch bản đã bị chặn bằng vector n-gram.
   - **Tác tử ma sát nhận thức (Cognitive Friction Agent)** đặt tối đa 3 câu hỏi phản biện ngắn gọn, giọng điệu bình tĩnh và dễ hiểu cho người lớn tuổi nhằm đánh vào lỗ hổng logic của kẻ gian (yêu cầu giữ bí mật, chuyển vào tài khoản cá nhân, chưa xác minh qua số chính thức), sau đó tổng hợp điểm rủi ro `final_risk` (0–100) gửi tới Người giám hộ mà không tự ý chặn giao dịch.
3. **Lớp 3 — Phê duyệt đồng giám hộ & Tự động xuất hồ sơ chứng cứ (`/api/transactions/[id]/decision`)**:
   Người giám hộ xem xét điểm rủi ro, bằng chứng trích xuất và lịch sử đối thoại phản biện để quyết định **Cho phép** hoặc **Chặn**. Khi giao dịch bị chặn, hệ thống tự động lập **Hồ sơ chứng cứ (Crime Dossier)** trong bảng `dossiers` và đưa số tài khoản/số điện thoại nhận vào `blacklist` cộng đồng (`source: "community"`) để bảo vệ những người dùng khác ngay lập tức.

### Kết quả đánh giá nội bộ (Tầng 2 & STT)
- **STT (`scripts/eval-stt.mjs`, 10 mẫu `data/audio/*.mp3`)**: Thành công `10/10`, WER trung bình **`3.2%`**, độ trễ trung bình (STT + Analyze) `6300 ms` (chi tiết: [docs/eval-stt.md](docs/eval-stt.md)).
- **Bộ kịch bản chỉnh (`data/scenarios/`, 10 kịch bản)**: Tỷ lệ phát hiện `scam >= 70` đạt **`6/8 (75.0%)`**, báo nhầm `0/2 (0.0%)`, phân loại `scam_type` đúng `10/10 (100.0%)` (chi tiết: [docs/eval-results.md](docs/eval-results.md), công thức chấm điểm: [docs/scoring.md](docs/scoring.md)).
- **Bộ kiểm chứng độc lập (`data/holdout/`, 6 kịch bản)**: Tỷ lệ phát hiện **`3/4 (75.0%)`**, báo nhầm **`0/2 (0.0%)`**, phân loại `scam_type` đúng `5/6 (83.3%)`, độ trễ trung bình `5273 ms`.

---

## 2. Công nghệ sử dụng (Tech Stack)

| Thành phần | Công nghệ / Phiên bản thực tế (`package.json`) | Vai trò |
|---|---|---|
| **Framework & Giao diện** | Next.js `14.2.15`, React `18.3.1`, TypeScript `^5.5.0` | Xây dựng ứng dụng web full-stack (App Router, API Routes, SSR) |
| **Xác thực & Cơ sở dữ liệu** | Supabase (`@supabase/supabase-js` `^2.45.0`, `@supabase/ssr` `^0.12.7`) | Supabase Auth (đăng nhập/phân quyền), PostgreSQL, Realtime, `pgvector` |
| **Kiểm thử tự động** | Vitest `^2.1.9` | Chạy unit test và integration test cho phân quyền & API routes |
| **Hạ tầng triển khai** | Vercel (`@vercel/functions` `^3.12.0`) | Triển khai ứng dụng và các serverless API functions |
| **Dịch vụ AI tích hợp** | Groq API, OpenRouter API (cùng chuỗi dự phòng `LLM_PROVIDER_CHAIN` / `STT_PROVIDER_CHAIN`) | Phân tích rủi ro giao dịch, đối thoại phản biện đa vòng & Speech-to-Text |

---

## 3. Cấu trúc thư mục chính

```text
X4_GuardianAI/
├── app/                  # Giao diện Next.js App Router và các API Routes
├── components/           # Các thành phần giao diện tái sử dụng
├── lib/                  # Logic nghiệp vụ, tích hợp Supabase, LLM/STT providers
├── prompts/              # Prompt hệ thống cho phân tích rủi ro & hội thoại phản biện
├── supabase/
│   ├── schema.sql        # Schema cơ sở dữ liệu khởi tạo
│   └── migrations/       # Các file migration tuần tự (002 đến 007)
├── data/                 # Kịch bản mẫu, dữ liệu holdout, fallback và âm thanh tổng hợp
├── docs/                 # Tài liệu kiến trúc, API contract, hướng dẫn deploy & kết quả đánh giá
├── scripts/              # Script kiểm thử, đánh giá AI/STT và kiểm tra bảo mật (check-secrets)
├── middleware.ts         # Middleware bảo vệ route và phiên đăng nhập Supabase
├── .env.example          # Mẫu cấu hình biến môi trường
└── package.json          # Khai báo dependencies và scripts
```

---

## 4. Hướng dẫn cài đặt & chạy cục bộ (Local Setup)

### Yêu cầu môi trường
- **Node.js** (khuyến nghị phiên bản 20 trở lên).
- Tài khoản và project **Supabase** (PostgreSQL + Supabase Auth).
- API key của **Groq** (khuyến nghị cho cả LLM và Speech-to-Text) và **OpenRouter** (dự phòng).

### Các bước thực hiện

#### Bước 1: Cài đặt các gói phụ thuộc
```bash
npm install
```

#### Bước 2: Cấu hình biến môi trường
Sao chép file `.env.example` sang `.env.local`:
```bash
cp .env.example .env.local
```
Mở `.env.local` và điền đầy đủ các biến môi trường theo danh sách trong `.env.example`:
- **Cấu hình Supabase** *(đặc biệt lưu ý `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY` để client/browser kết nối Supabase Auth)*:
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- **Cấu hình AI Providers & Models**:
  - `LLM_PROVIDER`, `STT_PROVIDER`
  - `LLM_PROVIDER_CHAIN`, `STT_PROVIDER_CHAIN`
  - `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_STT_MODEL`
  - `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`
  - `GEMINI_API_KEY`, `GEMINI_MODEL` *(tùy chọn)*
  - `OPENAI_API_KEY` *(tùy chọn)*
- **Bảo vệ endpoint `/api/reset-demo`**:
  - `RESET_KEY`, `RESET_SECRET_KEY` *(khớp với header `x-reset-key` khi reset dữ liệu demo)*

> *Lưu ý: Nếu để trống các biến Supabase, ứng dụng vẫn có thể khởi chạy ở chế độ bộ nhớ tạm để thử nghiệm nhanh, nhưng dữ liệu sẽ không được lưu trữ bền vững sau khi khởi động lại.*

#### Bước 3: Khởi tạo cơ sở dữ liệu & tài khoản demo trên Supabase
1. Truy cập **Supabase SQL Editor** trong project của bạn, chạy file `supabase/schema.sql` để khởi tạo cấu trúc bảng cơ sở, sau đó chạy tuần tự toàn bộ các file migration trong `supabase/migrations/`:
   - `002_flow.sql`
   - `003_profiles.sql`
   - `004_identity_mapping.sql`
   - `005_identity_uuid_columns.sql`
   - `006_guardian_relationship_lifecycle.sql`
   - `007_guardian_links_nullable_legacy.sql`
2. Truy cập mục **Authentication → Users** trên Supabase Dashboard để tạo các tài khoản demo (tài khoản Người dùng cá nhân và tài khoản Người giám hộ).

#### Bước 4: Chạy kiểm thử và khởi chạy ứng dụng
Kiểm tra rò rỉ khóa bí mật và chạy bộ kiểm thử:
```bash
node scripts/check-secrets.mjs
npx vitest run
```
Khởi chạy ở chế độ phát triển:
```bash
npm run dev
```
Hoặc build và chạy ở chế độ production:
```bash
npm run build && npm run start
```
Mở trình duyệt tại `http://localhost:3000` để sử dụng ứng dụng.

---

## 5. Khai báo Tài sản có sẵn, Thư viện mã nguồn mở & Công cụ AI đã dùng

### Thư viện mã nguồn mở (`package.json`)
- **`dependencies`**:
  - `next` (`14.2.15`): Framework React full-stack phục vụ giao diện và API routes.
  - `react` (`18.3.1`): Thư viện xây dựng giao diện người dùng theo thành phần.
  - `react-dom` (`18.3.1`): Kết xuất ứng dụng React lên DOM trình duyệt.
  - `@supabase/supabase-js` (`^2.45.0`): SDK tương tác với PostgreSQL, Auth và Realtime của Supabase.
  - `@supabase/ssr` (`^0.12.7`): Hỗ trợ quản lý phiên xác thực Supabase phía server (SSR & Middleware).
  - `@vercel/functions` (`^3.12.0`): Thư viện hỗ trợ các hàm serverless khi triển khai trên Vercel.
- **`devDependencies`**:
  - `typescript` (`^5.5.0`): Ngôn ngữ lập trình bổ sung kiểm tra kiểu tĩnh.
  - `vitest` (`^2.1.9`): Framework chạy kiểm thử đơn vị và kiểm thử route API.
  - `@types/node` (`^20.14.0`): Khai báo kiểu TypeScript cho môi trường Node.js.
  - `@types/react` (`^18.3.0`): Khai báo kiểu TypeScript cho thư viện React.

### Dịch vụ & Mô hình AI vận hành trong sản phẩm
- **Groq API**: Vận hành mô hình ngôn ngữ lớn (mặc định `openai/gpt-oss-120b`, tùy biến qua `GROQ_MODEL`) để phân tích kịch bản lừa đảo, dẫn dắt hội thoại phản biện đa vòng; đồng thời vận hành mô hình Speech-to-Text (`whisper-large-v3`, tùy biến qua `GROQ_STT_MODEL`) để chuyển giọng nói thành văn bản.
- **OpenRouter API**: Cung cấp mô hình LLM dự phòng trong chuỗi fallback (`LLM_PROVIDER_CHAIN`) đảm bảo tính sẵn sàng khi provider chính gặp giới hạn tốc độ.

### Công cụ AI hỗ trợ phát triển & kiểm thử
- **Google Antigravity IDE**
- **Claude**
- **Gemini**
- **ChatGPT (GPT-5.6 Luna)**

### Tài sản có sẵn
- Bộ kịch bản giao dịch mẫu, dữ liệu âm thanh tổng hợp và dữ liệu giả lập phục vụ kiểm thử trong thư mục `data/` (`data/scenarios/`, `data/holdout/`, `data/audio/`, `data/fallback/`, `data/match-variants/`). Toàn bộ dữ liệu là dữ liệu tổng hợp phục vụ mục đích kiểm thử, không chứa thông tin cá nhân thật và không sử dụng tài nguyên bên ngoài vi phạm bản quyền.
