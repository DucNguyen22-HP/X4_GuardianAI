export const metadata = { title: "Guardian AI" };
import "./globals.css";
import AppShell from "../components/AppShell";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body><AppShell>{children}</AppShell></body></html>;
}
