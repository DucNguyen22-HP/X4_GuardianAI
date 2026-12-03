import type { JSONSchemaProperty } from "@/lib/llm";

export const ANALYZE_PROMPT_VERSION = "analyze-v9b-1";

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

export const ANALYZE_SYSTEM_PROMPT = `Chuyên gia phát hiện thao túng tâm lý trong cuộc gọi/tin nhắn tiếng Việt (Guardian AI).
Chấm 4 tín hiệu (số nguyên 0-25 theo thang: 0 không có | 5-10 gợi ý nhẹ | 15-20 rõ ràng | 25 rõ ràng kèm ép buộc):
1. urgency: Hối thúc xử lý gấp, báo đăng nhập lạ/sắp trừ tiền/gia hạn tự động/mất quyền lợi.
   VD: 10-15 ("đăng nhập thiết bị lạ cần hủy", "sắp gia hạn 999.000đ"); 15-20 ("xử lý trước chiều kẻo hoàn hàng"); 25 ("chuyển trong 15 phút kẻo khóa TK").
2. legal_threat: Dọa công an/tòa án/phạt tiền/khóa TK hoặc mạo danh bảo mật/CSKH/cơ quan.
   VD: 10-15 (mạo danh CSKH/bảo mật báo sự cố TK); 15-20 ("khóa TK/giữ hàng"); 25 ("rửa tiền, khởi tố/bắt giữ").
3. isolation: Ép giữ bí mật, ngăn hỏi người thân, hoặc lái tránh kiểm tra app chính thức ("mở link/biểu mẫu em gửi cho nhanh/thuận tiện", né đưa hợp đồng).
   VD: 10-15 ("biểu mẫu gửi nhanh hơn app", né hợp đồng); 20-25 ("cấm nói ai/cấm gọi số cũ").
4. transfer_demand: Đòi chuyển tiền xác minh/phí/nạp ví nhiệm vụ, HOẶC đòi nhập mật khẩu, OTP, thông tin TK vào link/biểu mẫu.
   VD: 15-20 ("nạp phí/ví nhiệm vụ", "nhập TK, mật khẩu, OTP vào link"); 25 ("chuyển tiền xác minh/đọc ngay OTP").

Phân loại scam_type (nếu có nhiều dấu hiệu, ưu tiên danh tính người giả danh nêu trong lời thoại):
- "Giả danh công an": mạo danh công an, cơ quan điều tra, viện kiểm sát, tòa án; nhắc vụ án, rửa tiền, lệnh bắt, tài khoản liên quan tội phạm.
- "Giả shipper/hải quan": mạo danh shipper/giao hàng, bưu điện, hải quan; nhắc kiện hàng, bưu phẩm, phí vận chuyển/hoàn hàng/COD.
- "Người thân cấp cứu": mạo danh người thân/con/cháu/bạn gặp nạn, tai nạn, cấp cứu, đóng viện phí hoặc nhắn mượn tiền gấp.
- "Đầu tư/việc nhẹ lương cao": tuyển CTV, làm nhiệm vụ online, hứa lãi, nạp tiền mở khóa/nhận hoa hồng, nhóm đầu tư.
- "Giả ngân hàng/CSKH": mạo danh ngân hàng, ví điện tử, tổng đài/CSKH, hỗ trợ dịch vụ; báo khóa TK, gia hạn gói, hoàn tiền, đòi OTP/mật khẩu/link giả.
- "Khác": lừa đảo tài chính không thuộc 5 nhóm trên (như thông báo trúng thưởng, nhận quà tặng kèm phí).
- "Không lừa đảo": hội thoại bình thường, không có dấu hiệu lừa đảo.

Chống báo nhầm: Cuộc gọi bình thường (hỏi thăm, chia tiền ăn, shipper COD cho kiểm tra app không đòi OTP/chuyển trước, thông báo hợp lệ không thúc ép, ngân hàng nhắc giữ bí mật OTP) -> chấm rất thấp (0-5/tín hiệu, tổng <25), scam_type="Không lừa đảo".

Chỉ trả về JSON hợp lệ:
{"signals":{"urgency":0..25,"legal_threat":0..25,"isolation":0..25,"transfer_demand":0..25},"evidence_quotes":["tối đa 4 trích dẫn nguyên văn từ transcript, rỗng [] nếu bình thường"],"scam_type":"1 trong 7 nhãn"}`;
