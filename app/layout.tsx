export const metadata = { title: "Guardian AI" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body style={{ fontFamily: "system-ui", margin: 0 }}>{children}</body></html>;
}
