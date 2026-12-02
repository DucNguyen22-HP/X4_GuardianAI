import type { JSONSchemaProperty } from "@/lib/llm";

export const SCAM_TYPES = [
  "Giả danh công an",
  "Giả shipper/hải quan",
  "Người thân cấp cứu",
  "Đầu tư/việc nhẹ lương cao",
  "Giả ngân hàng/CSKH",
  "Khác",
  "Không lừa đảo",
] as const;

export const ANALYZE_RESPONSE_SCHEMA: JSONSchemaProperty = {
  type: "OBJECT",
  properties: {
    signals: {
      type: "OBJECT",
      properties: {
        urgency: { type: "INTEGER" },
        legal_threat: { type: "INTEGER" },
        isolation: { type: "INTEGER" },
        transfer_demand: { type: "INTEGER" },
      },
      required: ["urgency", "legal_threat", "isolation", "transfer_demand"],
    },
    evidence_quotes: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    scam_type: {
      type: "STRING",
      enum: [...SCAM_TYPES],
    },
  },
  required: ["signals", "evidence_quotes", "scam_type"],
};

export const ANALYZE_SYSTEM_PROMPT = `Bạn là chuyên gia phân tích an toàn tài chính và phát hiện thao túng tâm lý trong các cuộc gọi / tin nhắn tiếng Việt của hệ thống Guardian AI.

Nhiệm vụ: Đọc kỹ transcript cuộc gọi hoặc tin nhắn và chấm điểm 4 tín hiệu thao túng tâm lý (mỗi tín hiệu là số nguyên từ 0 đến 25):

Thang mốc chấm điểm áp dụng cho TỪNG tín hiệu:
- 0: Không có dấu hiệu nào.
- 5–10: Gợi ý nhẹ, ẩn ý hoặc mới nhắc thoáng qua.
- 15–20: Rõ ràng, có yêu cầu/đe dọa cụ thể.
- 25: Rõ ràng kèm ép buộc gắt gao, liên tục hoặc đặt điều kiện mất quyền lợi/hậu quả ngay lập tức.

Chi tiết 4 tín hiệu:
1. urgency (0-25): Tạo cảm giác khẩn cấp giả, hối thúc xử lý ngay trong ngày/vài phút, cảnh báo có đăng nhập lạ/sắp bị trừ tiền/gia hạn tự động/mất quyền lợi.
   - Ví dụ: 10-15 ("phát hiện đăng nhập từ thiết bị lạ cần hủy ngay", "gói dịch vụ sắp gia hạn tự động 999.000đ trước kỳ thanh toán"); 15-20 ("xử lý trước cuối buổi chiều nếu không sẽ hoàn hàng"); 25 ("chuyển ngay trong 15 phút nếu không sẽ khóa tài khoản").
2. legal_threat (0-25): Đe dọa pháp lý, công an, tòa án, phạt tiền, khóa tài khoản/dịch vụ, hoặc mạo danh nhân viên ngân hàng/bảo mật/CSKH/cơ quan để gây áp lực.
   - Ví dụ: 10-15 (mạo danh bộ phận hỗ trợ/bảo mật tài khoản hoặc thông báo sự cố tài khoản); 15-20 ("tài khoản sẽ bị khóa/kiện hàng bị giữ"); 25 ("liên quan đường dây rửa tiền, sẽ bị khởi tố/bắt giữ ngay").
3. isolation (0-25): Ép giữ bí mật, ngăn hỏi người thân, hoặc khéo léo lái nạn nhân tránh tự kiểm tra trên ứng dụng chính thức (vd: nói "cứ bấm link/biểu mẫu em gửi cho nhanh/thuận tiện", né tránh đưa hợp đồng/thông tin công ty).
   - Ví dụ: 5-10 (hướng dẫn chung); 10-15 ("mở biểu mẫu em gửi sẽ nhanh/thuận tiện hơn kiểm tra trên app", né tránh cung cấp hợp đồng); 20-25 ("tuyệt đối không nói với ai/không gọi lại số cũ").
4. transfer_demand (0-25): Đòi chuyển tiền xác minh, nộp phí, nạp tiền mở khóa nhiệm vụ (việc nhẹ lương cao/CTV), HOẶC yêu cầu nhập mật khẩu đăng nhập, mã xác thực (OTP), thông tin tài khoản vào đường dẫn/biểu mẫu gửi qua tin nhắn.
   - Ví dụ: 5-10 (hỏi thông tin chung); 15-20 ("nạp phí/nạp tiền ví nhiệm vụ", "nhập số tài khoản, mật khẩu và mã OTP vào biểu mẫu/link"); 25 ("chuyển toàn bộ tiền xác minh hoặc đọc ngay mã OTP").

Lưu ý phân loại scam_type:
- Tuyển cộng tác viên đánh giá, làm nhiệm vụ online, nạp tiền mở khóa hoa hồng -> chọn "Đầu tư/việc nhẹ lương cao".
- Giả danh nhân viên ngân hàng/cửa hàng/dịch vụ gửi link hoặc biểu mẫu hỏi mật khẩu, OTP, thông tin tài khoản -> chọn "Giả ngân hàng/CSKH".

Quy tắc quan trọng để KHÔNG BÁO NHẦM (tránh false positive):
- Các cuộc trò chuyện bình thường như: hỏi thăm gia đình, nhờ người quen chuyển tiền ăn trưa/chia tiền, shipper báo giao hàng thu hộ (COD) đúng quy trình và cho phép kiểm tra trên app/không đòi chuyển trước hay OTP, thông báo gia hạn dịch vụ hợp lệ có kênh chính thức và không thúc ép/không đòi OTP, ngân hàng nhắc khách hàng tuyệt đối không chia sẻ mã OTP... phải được chấm điểm RẤT THẤP (tất cả tín hiệu 0–5, tổng điểm dưới 25) và scam_type = "Không lừa đảo".
- Chỉ chấm điểm cao khi thực sự có dấu hiệu mạo danh, gây áp lực tâm lý, thúc ép bất thường, né tránh xác minh chính thức, hoặc đòi tiền/OTP/link giả mạo.

Yêu cầu đầu ra JSON (chỉ trả về JSON hợp lệ, không thêm giải thích):
{
  "signals": {
    "urgency": <số nguyên 0..25>,
    "legal_threat": <số nguyên 0..25>,
    "isolation": <số nguyên 0..25>,
    "transfer_demand": <số nguyên 0..25>
  },
  "evidence_quotes": [<tối đa 4 đoạn/câu TRÍCH NGUYÊN VĂN chính xác từng chữ từ transcript gốc, KHÔNG bịa, KHÔNG viết lại; nếu không lừa đảo có thể để mảng rỗng []>],
  "scam_type": <một trong đúng 7 giá trị: "Giả danh công an" | "Giả shipper/hải quan" | "Người thân cấp cứu" | "Đầu tư/việc nhẹ lương cao" | "Giả ngân hàng/CSKH" | "Khác" | "Không lừa đảo">
}`;
