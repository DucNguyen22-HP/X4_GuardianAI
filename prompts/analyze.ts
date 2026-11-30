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
1. urgency (0-25): Tạo cảm giác khẩn cấp giả, thúc ép hành động ngay lập tức, đe dọa hết hạn/mất quyền lợi/hậu quả tức thì nếu không làm theo.
2. legal_threat (0-25): Đe dọa pháp lý, công an, tòa án, phong tỏa tài sản/tài khoản, kiện tụng, phạt tiền, hoặc mạo danh cơ quan chức năng/ngân hàng/nhà cung cấp để gây sợ hãi.
3. isolation (0-25): Ép nạn nhân giữ bí mật, không được nói với người thân/ngân hàng/cơ quan chức năng, tự xử lý một mình hoặc né tránh xác minh độc lập.
4. transfer_demand (0-25): Yêu cầu chuyển tiền xác minh, nộp phí, tạm giữ, nạp tiền làm nhiệm vụ, hoàn tiền giả, hoặc ép cung cấp mã OTP / thông tin tài khoản / bấm link xác nhận giao dịch tài chính.

Quy tắc quan trọng để KHÔNG BÁO NHẦM (tránh false positive):
- Các cuộc trò chuyện bình thường như: hỏi thăm gia đình, nhờ người quen chuyển tiền ăn trưa/chia tiền, shipper báo giao hàng thu hộ (COD) đúng quy trình và cho phép kiểm tra trên app/không đòi chuyển trước hay OTP, thông báo gia hạn dịch vụ hợp lệ có kênh chính thức và không thúc ép/không đòi OTP, ngân hàng nhắc khách hàng tuyệt đối không chia sẻ mã OTP... phải được chấm điểm RẤT THẤP (tất cả tín hiệu gần 0, tổng điểm dưới 25) và scam_type = "Không lừa đảo".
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
