# Công thức chấm điểm rủi ro Tầng 2 (`risk_score`)

1. **4 tín hiệu thao túng tâm lý** (mỗi tín hiệu `0–25`, tổng thô `0–100`):
   - `urgency`: Tạo cảm giác khẩn cấp giả, hối thúc hành động ngay.
   - `legal_threat`: Đe dọa pháp lý/khóa dịch vụ hoặc mạo danh cơ quan, ngân hàng.
   - `isolation`: Ép giữ bí mật, né tránh xác minh độc lập với người thân hoặc kênh chính thức.
   - `transfer_demand`: Yêu cầu chuyển tiền, nộp phí, cung cấp mã OTP hoặc bấm link tài chính.
2. **Thang mốc chấm từng tín hiệu**: `0` (không có), `5–10` (gợi ý nhẹ), `15–20` (rõ ràng), `25` (rõ ràng kèm ép buộc).
3. **Quy tắc sàn rủi ro (tối thiểu 70)**:
   - Công thức: nếu `scam_type != "Không lừa đảo"` **và** `transfer_demand >= 15` **và** `max(urgency, legal_threat, isolation) >= 10` thì `risk_score = max(tổng 4 tín hiệu, 70)`.
   - Lý do nghiệp vụ: Nhiều kịch bản lừa đảo đời thực (như giả shipper thu phí nhỏ, hoàn tiền dư, gia hạn dịch vụ) không dùng đe dọa pháp lý (`legal_threat = 0`) nên tổng cộng cơ học dễ bị kẹt ở mức `40–65`, bỏ lọt dưới ngưỡng cảnh báo `70`. Khi đã có đồng thời **ý định lấy tiền/OTP rõ ràng** (`>= 15`) và **thủ thuật gây áp lực/né tránh xác minh** (`>= 10`), giao dịch đủ điều kiện đưa vào Tầng hỏi phản biện (`/api/verify`) và chờ Giám hộ quyết định.
4. **Ngưỡng cảnh báo giữ nguyên**: `risk_score >= 70` (chỉ đưa vào diện rà soát, AI không tự chặn).
