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

export interface AnalyzeRequest {
  text?: string;
  audio_base64?: string;
  mime?: string;
  sample_id?: string;
  transaction_id?: string;
  no_cache?: boolean;
  no_match?: boolean;
}
export interface SimilarScenarioMatch {
  similarity: number;
  scam_type: string;
  matched_at: string;
  matches: number;
}
export interface AnalyzeResponse {
  transcript: string;
  risk_score: number;                       // 0-100
  signals: { urgency: number; legal_threat: number; isolation: number; transfer_demand: number }; // mỗi cái 0-25
  evidence_quotes: string[];
  scam_type: string;
  provider?: string;
  cached?: boolean;
  mock?: boolean;
  fallback?: boolean;
  similar_scenario?: SimilarScenarioMatch;
}

export interface VerifyRequest { transaction_id: string; answer?: string; history?: { q: string; a: string }[] }
export interface VerifyResponse {
  next_question?: string;
  final_risk?: number;
  done: boolean;
  round?: number;
  max_rounds?: number;
  fallback?: boolean;
  mock?: boolean;
}

export interface DossierRequest { transaction_id: string }
export interface DossierResponse {
  id?: string;
  transaction_id?: string;
  risk_score?: number;
  summary?: string;
  summary_source?: "template" | "ai";
  entities: { account: string; phone?: string; name?: string; amount: number };
  scam_type: string;
  evidence: string[];
  blacklisted: boolean;
  created_at: string;
  mock?: boolean;
}

export interface DossierListItem {
  id: string;
  transaction_id: string;
  entities: DossierResponse["entities"];
  scam_type: string;
  risk_score?: number;
  blacklisted: boolean;
  summary?: string;
  summary_source?: DossierResponse["summary_source"];
  evidence: string[];
  created_at: string;
}

export interface DossierListResponse {
  items: DossierListItem[];
  next_cursor: string | null;
  has_more: boolean;
}

// ===== GIAO DỊCH, GIÁM HỘ & VÍ GIẢ LẬP =====
export type TxStatus = "pending" | "blocked" | "completed"; // pending: đang giữ chờ Giám hộ; blocked: bị chặn; completed: đã chuyển (ví giả lập)

export interface Transaction {
  id: string;
  user_id: string;
  user_display_name?: string;
  recipient_account: string;
  recipient_phone?: string;
  recipient_name?: string;
  amount: number;
  note?: string;
  status: TxStatus;
  verdict: "allow" | "block" | "review";
  reasons: string[];
  risk_score?: number;
  scam_type?: string;
  transcript?: string;
  evidence_quotes?: string[];
  qa_history: { q: string; a: string | null }[];
  final_risk?: number;
  guardian_id?: string;
  guardian_decision?: "block" | "allow";
  guardian_decided_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateTransactionRequest {
  user_id: string;
  auth_user_id?: string;
  recipient_account: string;
  recipient_phone?: string;
  recipient_name?: string;
  amount: number;
  note?: string;
  hour?: number;
}

export interface CreateTransactionResponse {
  transaction: Transaction;
  screen: ScreenResponse;
  mock?: boolean;
}

export interface GuardianPendingResponse {
  items: Transaction[];
  mock?: boolean;
}

export interface GuardianDecisionRequest {
  guardian_id: string;
  decision: "block" | "allow";
}

export interface GuardianDecisionResponse {
  transaction: Transaction;
  dossier?: DossierResponse;
  dossier_error?: boolean;
  mock?: boolean;
}

export interface WalletResponse {
  user_id: string;
  display_name: string;
  balance: number;
  recent: Transaction[];
  mock?: boolean;
}

export interface ApiErrorResponse {
  error: string;
  code?: string;
}
