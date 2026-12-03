"use client";

import { FormEvent, useState } from "react";
import type { ApiErrorResponse, CreateTransactionRequest, ScreenRequest, ScreenResponse, Transaction } from "../../lib/types";
import { Card, ErrorState, LoadingState, PageHeader, PrimaryButton, SecondaryButton, StatusBadge } from "../../components/ui";

type ScreenApiRequest = Omit<ScreenRequest, "user_id">;
type TransactionApiRequest = Omit<CreateTransactionRequest, "user_id" | "auth_user_id">;

const ruleLabels: Record<string, string> = {
  BLACKLIST_ACCOUNT: "Recipient account has been reported",
  BLACKLIST_PHONE: "Recipient phone has been reported",
  HIGH_RATIO: "Transfer is large compared with your balance",
  NEW_RECIPIENT: "Recipient is new",
  ODD_HOUR: "Transfer is happening at an unusual hour",
};

const formatVnd = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);

export default function TransferPage() {
  const [form, setForm] = useState({ account: "", name: "", phone: "", bank: "", amount: "", note: "" });
  const [result, setResult] = useState<ScreenResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transaction, setTransaction] = useState<Transaction | null>(null);

  const update = (field: keyof typeof form, value: string) => setForm((current) => ({ ...current, [field]: value }));

  async function screenTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setTransaction(null);
    const amount = Number(form.amount.replace(/[^0-9]/g, ""));
    if (!form.account.trim() || !amount || amount <= 0) {
      setError("Enter a recipient account and an amount greater than 0.");
      return;
    }
    const request: ScreenApiRequest = {
      recipient_account: form.account.trim(),
      recipient_name: form.name.trim() || undefined,
      recipient_phone: form.phone.trim() || undefined,
      amount,
      note: form.note.trim() || undefined,
    };
    setLoading(true);
    try {
      const response = await fetch("/api/screen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
      const data = await response.json().catch(() => null) as (ScreenResponse & ApiErrorResponse) | null;
      if (response.status === 401) throw new Error("Please sign in before checking transfer safety.");
      if (response.status === 403) throw new Error("Your account is not linked to a wallet.");
      if (!response.ok || !data || !data.verdict) throw new Error(data?.error || "Safety check failed. Try again.");
      setResult(data);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function createTransfer() {
    if (!result || creating) return;
    setError(""); setCreating(true);
    const amount = Number(form.amount.replace(/[^0-9]/g, ""));
    const request: TransactionApiRequest = { recipient_account: form.account.trim(), recipient_name: form.name.trim() || undefined, recipient_phone: form.phone.trim() || undefined, amount, note: form.note.trim() || undefined };
    try {
      const response = await fetch("/api/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
      const data = await response.json().catch(() => null) as { transaction?: Transaction; error?: string } | null;
      if (response.status === 401) throw new Error("Please sign in before submitting a transfer.");
      if (response.status === 403) throw new Error("Your account is not authorized to create transfers.");
      if (!response.ok || !data?.transaction) throw new Error(data?.error || "Transfer could not be submitted. Try again.");
      setTransaction(data.transaction);
      if (data.transaction.status === "pending") window.location.assign(`/intervention?transaction_id=${encodeURIComponent(data.transaction.id)}`);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Transfer could not be submitted."); }
    finally { setCreating(false); }
  }

  return <div className="page-stack">
    <PageHeader eyebrow="Money Transfer" title="Send money safely" description="Guardian AI checks transfer risk before it leaves your wallet." />
    <div className="grid grid-2 transfer-cards">
      <Card>
        <h2>Transfer details</h2>
        <p className="muted">Enter recipient and amount to begin.</p>
        <form className="transfer-form" onSubmit={screenTransfer}>
          <div className="field-grid">
            <label>Recipient account<input value={form.account} onChange={(event) => update("account", event.target.value)} placeholder="Enter account number" /></label>
            <label>Recipient name<input value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="Optional" /></label>
          </div>
          <div className="field-grid">
            <label>Phone number<input value={form.phone} onChange={(event) => update("phone", event.target.value)} placeholder="Optional" /></label>
            <label>Bank<select value={form.bank} onChange={(event) => update("bank", event.target.value)}><option value="">Select bank</option><option>Example Bank</option></select></label>
          </div>
          <label>Transfer amount<input value={form.amount} onChange={(event) => update("amount", event.target.value)} inputMode="decimal" placeholder="0 ₫" /></label>
          <label>Transfer note<textarea value={form.note} onChange={(event) => update("note", event.target.value)} placeholder="Optional note" rows={3} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions"><PrimaryButton type="submit">{loading ? "Checking…" : "Check transfer safety"}</PrimaryButton></div>
        </form>
      </Card>
      <Card>
        <h2>Transfer safety</h2>
        <p className="muted">Guardian AI will review recipient, amount and timing before confirmation.</p>
        {loading && <LoadingState label="Checking transfer safety…" />}
        {!loading && !result && !error && <div className="safety-placeholder">Protection check<br /><strong>Not started</strong></div>}
        {!loading && error && <ErrorState title="Safety check unavailable" description={error} />}
        {!loading && result && <ScreeningResult result={result} form={form} transaction={transaction} creating={creating} onConfirm={() => void createTransfer()} />}
        {!loading && !result && <SecondaryButton href="/">Back to wallet</SecondaryButton>}
      </Card>
    </div>
  </div>;
}

function ScreeningResult({ result, form, transaction, creating, onConfirm }: { result: ScreenResponse; form: { account: string; amount: string }; transaction: Transaction | null; creating: boolean; onConfirm: () => void }) {
  const amount = Number(form.amount.replace(/[^0-9]/g, ""));
  if (result.verdict === "allow") return <div className="screening-result"><div className="result-heading"><h3>{transaction?.status === "completed" ? "Transfer completed" : "Screening passed"}</h3><StatusBadge status={transaction?.status === "completed" ? "Completed" : "Safe"} /></div><p className="muted">No immediate risk was found.</p><div className="transfer-summary"><span>Recipient<strong>{form.account}</strong></span><span>Amount<strong>{formatVnd(amount)}</strong></span></div>{transaction?.status === "completed" ? <p className="success-message">Transfer submitted successfully.</p> : <PrimaryButton onClick={onConfirm} disabled={creating}>{creating ? "Submitting…" : "Confirm transfer"}</PrimaryButton>}</div>;
  const blocked = result.verdict === "block";
  return <div className={`screening-result ${blocked ? "blocked-result" : "review-result"}`}><div className="result-heading"><h3>{transaction?.status === "blocked" || blocked ? "Transfer blocked" : "Review required"}</h3><StatusBadge status={transaction?.status === "blocked" || blocked ? "Blocked" : "Review"} /></div><p>{transaction?.status === "blocked" || blocked ? "Guardian AI stopped this transfer for your protection." : "Please review this transfer before continuing."}</p><ul className="reason-list">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>{result.rule_hits.length > 0 && <div><p className="card-label">Risk signals</p><ul className="reason-list">{result.rule_hits.map((hit) => <li key={hit}>{ruleLabels[hit] || hit}</li>)}</ul></div>}{result.blacklist_source && <p className="muted">Report source: {result.blacklist_source}</p>}{blocked ? <PrimaryButton onClick={onConfirm} disabled={creating || Boolean(transaction)}>{creating ? "Submitting…" : transaction ? "Transfer blocked" : "Submit transfer"}</PrimaryButton> : <PrimaryButton onClick={onConfirm} disabled={creating}>{creating ? "Submitting…" : "Verify with AI"}</PrimaryButton>}</div>;
}