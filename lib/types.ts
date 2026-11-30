// ===== HỢP ĐỒNG DỮ LIỆU (A và B cùng bám theo file này) =====
export type Verdict = "allow" | "block" | "review";

export interface ScreenRequest {
  user_id: string;            // vd "user_a"
  recipient_account: string;  // STK nhận
  recipient_phone?: string;
  recipient_name?: string;
  amount: number;             // VND
  note?: string;
  hour?: number;              // 0-23 (giờ VN). Không gửi thì lấy giờ server theo UTC+7
}
export interface ScreenResponse {
  verdict: Verdict;
  reasons: string[];          // lý do tiếng Việt, hiển thị thẳng lên UI
  rule_hits: string[];        // mã máy đọc: BLACKLIST_ACCOUNT, BLACKLIST_PHONE, HIGH_RATIO, NEW_RECIPIENT, ODD_HOUR
  blacklist_source?: string;  // vd "seed" | "community"
  balance?: number;
  ratio?: number;             // amount / balance
}

export interface AnalyzeRequest { text?: string; audio_base64?: string; mime?: string; sample_id?: string }
export interface AnalyzeResponse {
  transcript: string;
  risk_score: number;                       // 0-100
  signals: { urgency: number; legal_threat: number; isolation: number; transfer_demand: number }; // mỗi cái 0-25
  evidence_quotes: string[];
  scam_type: string;
  mock?: boolean;
  fallback?: boolean;
}

export interface VerifyRequest { transaction_id: string; answer?: string; history?: { q: string; a: string }[] }
export interface VerifyResponse {
  next_question?: string;
  final_risk?: number;
  done: boolean;
  mock?: boolean;
}

export interface DossierRequest { transaction_id: string; guardian_decision?: "block" | "allow" }
export interface DossierResponse {
  entities: { account: string; phone?: string; name?: string; amount: number };
  scam_type: string;
  evidence: string[];
  blacklisted: boolean;
  created_at: string;
  mock?: boolean;
}
