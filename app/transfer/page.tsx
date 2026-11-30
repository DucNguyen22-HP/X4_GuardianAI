"use client";

import { FormEvent, useState } from "react";
import type { ScreenRequest, ScreenResponse } from "../../lib/types";
import { Card, ErrorState, LoadingState, PageHeader, PrimaryButton, SecondaryButton, StatusBadge } from "../../components/ui";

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
  const [confirmed, setConfirmed] = useState(false);

  const update = (field: keyof typeof form, value: string) => setForm((current) => ({ ...current, [field]: value }));

  async function screenTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setConfirmed(false);
    const amount = Number(form.amount.replace(/[^0-9]/g, ""));
    if (!form.account.trim() || !amount || amount <= 0) {
      setError("Enter a recipient account and an amount greater than 0.");
      return;
    }
    const request: ScreenRequest = {
      user_id: "user_a",
      recipient_account: form.account.trim(),
      recipient_name: form.name.trim() || undefined,
      recipient_phone: form.phone.trim() || undefined,
      amount,
      note: form.note.trim() || undefined,
    };
    setLoading(true);
    try {
      const response = await fetch("/api/screen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
      const data = await response.json().catch(() => null) as (ScreenResponse & { error?: string }) | null;
      if (!response.ok || !data || !data.verdict) throw new Error(data?.error || "Safety check failed. Try again.");
      setResult(data);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Network error. Try again.");
    } finally {
      setLoading(false);
    }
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
        {!loading && result && <ScreeningResult result={result} form={form} confirmed={confirmed} onConfirm={() => setConfirmed(true)} />}
        {!loading && !result && <SecondaryButton href="/">Back to wallet</SecondaryButton>}
      </Card>
    </div>
  </div>;
}

function ScreeningResult({ result, form, confirmed, onConfirm }: { result: ScreenResponse; form: { account: string; amount: string }; confirmed: boolean; onConfirm: () => void }) {
  const amount = Number(form.amount.replace(/[^0-9]/g, ""));
  if (result.verdict === "allow") return <div className="screening-result"><div className="result-heading"><h3>Screening passed</h3><StatusBadge status="Safe" /></div><p className="muted">No immediate risk was found.</p><div className="transfer-summary"><span>Recipient<strong>{form.account}</strong></span><span>Amount<strong>{formatVnd(amount)}</strong></span></div>{confirmed ? <p className="success-message">Demo confirmation complete. No real money has been transferred.</p> : <><p className="muted demo-note">This is a demo confirmation only. No real money will be transferred.</p><PrimaryButton onClick={onConfirm}>Confirm demo transfer</PrimaryButton></>}</div>;
  const blocked = result.verdict === "block";
  return <div className={`screening-result ${blocked ? "blocked-result" : "review-result"}`}><div className="result-heading"><h3>{blocked ? "Transfer blocked" : "Review required"}</h3><StatusBadge status={blocked ? "Blocked" : "Review"} /></div><p>{blocked ? "Guardian AI stopped this transfer for your protection." : "Please review this transfer before continuing."}</p><ul className="reason-list">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>{result.rule_hits.length > 0 && <div><p className="card-label">Risk signals</p><ul className="reason-list">{result.rule_hits.map((hit) => <li key={hit}>{ruleLabels[hit] || hit}</li>)}</ul></div>}{result.blacklist_source && <p className="muted">Report source: {result.blacklist_source}</p>}{!blocked && <PrimaryButton href="/intervention">Review with AI</PrimaryButton>}</div>;
}