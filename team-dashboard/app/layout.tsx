import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "제때 · 국내선 지연 정보",
  description: "예약부터 도착까지, 내 국내선 비행기가 제때 뜨는지 알려 주는 서비스",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
