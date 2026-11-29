# Guardian AI – Vietnamese Scenario Dataset v2

Bộ dữ liệu gồm 10 tình huống tổng hợp bằng tiếng Việt:

- 8 tình huống lừa đảo: giao hàng giả, tuyển dụng/làm nhiệm vụ, giả mạo người thân gặp khẩn cấp, đánh cắp OTP/2FA, trúng thưởng, gia hạn đăng ký giả, hoàn tiền giả và xác minh tài khoản ngân hàng giả.
- 2 tình huống bình thường: xác nhận giao hàng hợp lệ và thông báo gia hạn dịch vụ hợp lệ.

## Cấu trúc mỗi JSON

- `id`, `title`, `scenario_type`, `category`, `language`
- `source_modality`: loại đầu vào dự kiến (`sms`, `voice`)
- `message_example`: ví dụ dạng tin nhắn
- `spoken_script`: lời thoại tiếng Việt dùng để tạo audio TTS
- `expected_risk_level`: nhãn kỳ vọng `LOW`, `MEDIUM` hoặc `HIGH`
- `expected_signals`: bốn tín hiệu dạng số từ 0 đến 25, theo schema hiện tại của `AnalyzeResponse.signals`
- `expected_signal_labels`: các tín hiệu nổi bật được kỳ vọng xuất hiện; không nhất thiết liệt kê mọi tín hiệu có điểm khác 0
- `expected_attack_vectors`: dạng tấn công như `phishing_link`, `credential_theft`, `advance_fee`
- `expected_entities`: thực thể giả lập, không chứa thông tin cá nhân thật
- `expected_action`: hành động kỳ vọng ở mức demo (`review` hoặc `allow`)
- `tts_voice`, `tts_rate`: cấu hình giọng đọc gợi ý

## Lưu ý quan trọng về contract AI hiện tại

Trong source Guardian AI được cung cấp để tham chiếu, `AnalyzeResponse.signals` chỉ có bốn trường: `urgency`, `legal_threat`, `isolation`, `transfer_demand`. Các trường như `phishing_link`, `credential_theft`, `otp_theft`, `refund_scam` được đặt trong `expected_attack_vectors` để phân loại dataset, **không phải** trường mới của API.

Một số tình huống như đánh cắp OTP, link hủy đăng ký giả, hoàn tiền giả và xác minh ngân hàng giả có thể nguy hiểm dù không có yêu cầu chuyển tiền, đe dọa pháp lý hoặc cô lập nạn nhân. Vì vậy, bốn điểm tín hiệu hiện tại có thể chưa mô tả đủ rủi ro của chúng. Hãy trao đổi với Backend A trước khi mở rộng API contract; không tự sửa `lib/types.ts`.

## Cách hiểu nhãn

`expected_risk_level`, `expected_signals` và `expected_action` là nhãn giả thuyết do nhóm tự xây dựng để kiểm thử prompt/model. Chúng chưa phải ground truth đã xác minh, không phải đầu ra của Guardian AI và không chứng minh độ chính xác thực tế. Nên review nhãn với A trước khi tính precision, recall hoặc false-positive rate.

## Dữ liệu và quyền riêng tư

Toàn bộ tên dịch vụ, mã đơn, tài khoản và tổ chức trong bộ này là dữ liệu giả lập. Không dùng URL thật; không chứa OTP thực; không dùng số tài khoản hoặc số điện thoại cá nhân. Các ví dụ cố ý không cung cấp đường dẫn độc hại có thể truy cập.

## Validate JSON

Từ thư mục gốc repository:

```powershell
py scripts/validate_scenarios.py
```

## Tạo audio TTS trên Windows

Cần Python và kết nối Internet. Không cần OpenAI API key hoặc Groq API key.

```powershell
py -m pip install -r requirements-tts.txt
py scripts/validate_scenarios.py
py scripts/generate_tts.py --id SCAM-01
```

Nếu nghe thử ổn, tạo toàn bộ audio:

```powershell
py scripts/generate_tts.py --all
```

Audio được lưu tại `data/audio/` với tên file khớp ID, ví dụ `SCAM-01.mp3`.
