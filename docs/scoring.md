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
5. **Quy tắc so khớp kịch bản cộng đồng (`/api/analyze`)**:
   - Sau khi có kết quả AI cơ sở (kể cả từ `analysis_cache`), hệ thống so khớp transcript với tối đa 200 giao dịch gần nhất đã bị Giám hộ chặn (`status = "blocked"`, `guardian_decision = "block"`, có `transcript`, loại trừ chính `transaction_id` đang xét) bằng cosine similarity trên vector thưa unigram + bigram từ (hashing trick, trọng số sublinear `1 + log tf`), ngưỡng `SCENARIO_MATCH_THRESHOLD = 0.42` (hiệu chỉnh qua `scripts/eval-match.mjs`).
   - **Chốt chặn chống báo nhầm**: chỉ áp dụng kết quả khớp khi **(độ giống `>= 0.42` VÀ `risk_score` cơ sở của AI `>= 30`, tức `SCENARIO_MATCH_MIN_BASE_RISK = 30`)** HOẶC **độ giống `>= 0.60` (`SCENARIO_MATCH_STRONG = 0.60`)**. Ngoài hai trường hợp này, coi như không khớp (không gắn `similar_scenario`, không đổi điểm hay nhãn).
   - Khi thỏa điều kiện khớp: gắn `similar_scenario { similarity, scam_type, matched_at, matches }`, đặt `risk_score = max(risk_score, 80)`. Chỉ thay `scam_type` bằng nhãn của kịch bản khớp khi AI trả `"Không lừa đảo"` hoặc `"Khác"` **VÀ** độ giống `>= 0.60`; dưới `0.60` giữ nguyên nhãn của AI. Có thể tắt qua `SCENARIO_MATCH=off` hoặc cờ `no_match: true` trong request.
