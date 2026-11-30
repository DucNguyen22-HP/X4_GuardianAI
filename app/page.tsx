import { Card, PageHeader, PrimaryButton, StatusBadge } from "../components/ui";

export default function Home() {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Wallet" title="Good morning, Bác Lan" description="Your money is protected by Guardian AI." action={<PrimaryButton href="/transfer">Transfer money</PrimaryButton>} />
      <section className="grid grid-2">
        <Card className="balance-card"><p className="card-label">Available balance</p><strong className="balance">20,000,000 ₫</strong><p className="muted">Updated a few moments ago</p></Card>
        <Card><div className="card-heading"><div><p className="card-label">Protection status</p><h2>Guardian AI is active</h2></div><StatusBadge status="Safe" /></div><p className="muted">No urgent action needed.</p></Card>
      </section>
      <section className="grid grid-2">
        <Card><div className="card-heading"><h2>Recent transactions</h2><a href="/transfer" className="text-link">New transfer</a></div><div className="transaction-list"><div><span><strong>Nguyen Van A</strong><small>Today, 09:42</small></span><span><strong>-500,000 ₫</strong><StatusBadge status="Safe" /></span></div><div><span><strong>Electricity bill</strong><small>Yesterday, 14:10</small></span><span><strong>-850,000 ₫</strong><StatusBadge status="Completed" /></span></div></div></Card>
        <Card><div className="card-heading"><h2>Protection summary</h2><StatusBadge status="Protected" /></div><div className="metric-row"><span>Safe transfers</span><strong>12</strong></div><div className="metric-row"><span>Under review</span><strong>1</strong></div><div className="metric-row"><span>Blocked attempts</span><strong>0</strong></div></Card>
      </section>
    </div>
  );
}
