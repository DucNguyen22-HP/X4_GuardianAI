import type { ScreenRequest, ScreenResponse } from "./types";

export interface Ctx {
  balance: number;
  knownRecipients: string[];
  blacklistAccount?: { source: string; scam_type?: string } | null;
  blacklistPhone?: { source: string } | null;
}

export const THRESHOLDS = { ratio: 0.8, oddFrom: 23, oddTo: 5 };

export function vnHour(): number {
  return new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
}

export function screen(req: ScreenRequest, ctx: Ctx): ScreenResponse {
  const reasons: string[] = [];
  const hits: string[] = [];
  const ratio = ctx.balance > 0 ? req.amount / ctx.balance : 0;
  const hour = req.hour ?? vnHour();

  // Blacklist cứng -> chặn ngay, không cần AI
  if (ctx.blacklistAccount) {
    hits.push("BLACKLIST_ACCOUNT");
    reasons.push(`Số tài khoản ${req.recipient_account} đã bị cộng đồng báo cáo lừa đảo.`);
  }
  if (ctx.blacklistPhone) {
    hits.push("BLACKLIST_PHONE");
    reasons.push(`Số điện thoại ${req.recipient_phone} nằm trong danh sách lừa đảo.`);
  }
  if (hits.length) {
    return { verdict: "block", reasons, rule_hits: hits, blacklist_source: ctx.blacklistAccount?.source ?? ctx.blacklistPhone?.source, balance: ctx.balance, ratio };
  }

  // Rule hành vi
  if (ratio > THRESHOLDS.ratio) {
    hits.push("HIGH_RATIO");
    reasons.push(`Chuyển ${Math.round(ratio * 100)}% số dư trong một lần.`);
  }
  if (!ctx.knownRecipients.includes(req.recipient_account)) {
    hits.push("NEW_RECIPIENT");
    reasons.push("Người nhận chưa từng giao dịch với bạn.");
  }
  if (hour >= THRESHOLDS.oddFrom || hour < THRESHOLDS.oddTo) {
    hits.push("ODD_HOUR");
    reasons.push(`Giao dịch vào giờ bất thường (${hour}h).`);
  }

  // Cần >=2 tín hiệu mới đẩy sang Tầng 2 (giảm báo nhầm); 1 tín hiệu thì cho qua
  const verdict = hits.length >= 2 ? "review" : "allow";
  return { verdict, reasons, rule_hits: hits, balance: ctx.balance, ratio };
}
