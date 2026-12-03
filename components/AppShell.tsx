"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

const links = [{ href: "/", label: "Wallet", icon: "▦" }, { href: "/transfer", label: "Transfer", icon: "↗" }, { href: "/intervention", label: "AI Protection", icon: "✦" }, { href: "/guardian", label: "Guardian", icon: "♙" }, { href: "/dossier", label: "Crime Dossier", icon: "▤" }];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname(); const [open, setOpen] = useState(false); const [email, setEmail] = useState("");
  useEffect(() => { if (pathname === "/login" || pathname === "/register") return; void createSupabaseBrowserClient().auth.getUser().then(({ data }) => setEmail(data.user?.email || "")); }, [pathname]);
  const nav = <nav className="nav-list">{links.map((link) => <a key={link.href} href={link.href} onClick={() => setOpen(false)} className={pathname === link.href ? "active" : ""}><span>{link.icon}</span>{link.label}</a>)}<a href="/guardian/manage" onClick={() => setOpen(false)} className={pathname === "/guardian/manage" ? "active" : ""}><span>⚙</span>Quản lý Guardian</a></nav>;
  if (pathname === "/login" || pathname === "/register") return <>{children}</>;
  return <div className="app-shell"><aside className={`sidebar ${open ? "open" : ""}`}><div className="brand"><span className="brand-mark">G</span><span>Guardian <b>AI</b></span></div>{nav}<div className="sidebar-footer">Protected wallet<br /><strong>● Online</strong></div></aside><div className="shell-main"><header className="top-header"><button className="menu-button" onClick={() => setOpen(!open)} aria-label="Open navigation">☰</button><div className="top-title">{links.find((link) => link.href === pathname)?.label || "Guardian AI"}</div><div className="top-actions"><span className="auth-email">{email}</span><button className="profile" style={{ width: "auto", minWidth: 76, height: 38, padding: "0 14px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8 }} onClick={async () => { await createSupabaseBrowserClient().auth.signOut(); window.location.href = "/login"; }}>Logout</button></div></header><main className="content">{children}</main><nav className="mobile-nav">{links.slice(0, 5).map((link) => <a key={link.href} href={link.href} className={pathname === link.href ? "active" : ""}><span>{link.icon}</span><small>{link.label === "AI Protection" ? "AI" : link.label.split(" ")[0]}</small></a>)}</nav></div></div>;
}