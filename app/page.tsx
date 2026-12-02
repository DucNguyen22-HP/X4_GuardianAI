"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiErrorResponse, WalletResponse } from "../lib/types";
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, PrimaryButton, StatusBadge } from "../components/ui";

const formatVnd = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);
const formatDate = (value: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function Home() {
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadWallet = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/wallet?user_id=user_a", { cache: "no-store" });
      const data = await response.json().catch(() => null) as WalletResponse & ApiErrorResponse | null;
      if (!response.ok || !data || !Array.isArray(data.recent)) throw new Error(data?.error || "Wallet data could not load.");
      setWallet(data);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Wallet data could not load."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadWallet(); }, [loadWallet]);
  if (loading) return <div className="page-stack"><PageHeader eyebrow="Wallet" title="Wallet" description="Your money is protected by Guardian AI." /><LoadingState label="Loading wallet…" /></div>;
  if (error || !wallet) return <div className="page-stack"><PageHeader eyebrow="Wallet" title="Wallet" description="Your money is protected by Guardian AI." /><ErrorState title="Wallet data could not load" description={error || "Your balance may be temporarily unavailable."} action={<PrimaryButton onClick={() => void loadWallet()}>Try again</PrimaryButton>} /></div>;
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Wallet" title={`Good morning, ${wallet.display_name}`} description="Your money is protected by Guardian AI." action={<PrimaryButton href="/transfer">Transfer money</PrimaryButton>} />
      <section className="grid grid-2">
        <Card className="balance-card"><p className="card-label">Available balance</p><strong className="balance">{formatVnd(wallet.balance)}</strong><p className="muted">Updated a few moments ago</p></Card>
        <Card><div className="card-heading"><div><p className="card-label">Protection status</p><h2>Guardian AI is active</h2></div><StatusBadge status="Safe" /></div><p className="muted">No urgent action needed.</p></Card>
      </section>
      <section className="grid grid-2">
        <Card><div className="card-heading"><h2>Recent transactions</h2><a href="/transfer" className="text-link">New transfer</a></div>{wallet.recent.length === 0 ? <EmptyState title="No transactions yet" description="Your protected transactions will appear here." action={<PrimaryButton href="/transfer">Make your first transfer</PrimaryButton>} /> : <div className="transaction-list">{wallet.recent.map((transaction) => <div key={transaction.id}><span><strong>{transaction.recipient_name || transaction.recipient_account}</strong><small>{formatDate(transaction.created_at)}</small></span><span><strong>-{formatVnd(transaction.amount)}</strong><StatusBadge status={transaction.status === "completed" ? "Completed" : transaction.status === "blocked" ? "Blocked" : "Pending"} /></span></div>)}</div>}</Card>
        <Card><div className="card-heading"><h2>Protection summary</h2><StatusBadge status="Recent data" /></div><p className="muted demo-note">Counts use only transactions returned by wallet API (maximum 10 recent transactions).</p><div className="metric-row"><span>Safe transfers</span><strong>{wallet.recent.filter((transaction) => transaction.status === "completed").length}</strong></div><div className="metric-row"><span>Under review</span><strong>{wallet.recent.filter((transaction) => transaction.status === "pending").length}</strong></div><div className="metric-row"><span>Blocked attempts</span><strong>{wallet.recent.filter((transaction) => transaction.status === "blocked").length}</strong></div></Card>
      </section>
    </div>
  );
}
