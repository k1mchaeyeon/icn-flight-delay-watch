import type { Metadata } from "next";
import "./globals.css";

const TITLE = "제때 · 국내선 지연 정보";
const DESC = "예약부터 도착까지, 내 국내선 비행기가 제때 뜨는지 알려 주는 서비스";

// 링크 미리보기(카카오톡·슬랙 등): og:image 는 app/opengraph-image.png(1200×630)를 Next 가 붙인다.
// 카카오톡은 미리보기를 캐시하므로 이미지를 바꾸면 카카오 개발자 사이트의 공유 디버거에서 캐시를 지운다.
export const metadata: Metadata = {
  metadataBase: new URL("https://assac.cloud"),
  title: TITLE,
  description: DESC,
  openGraph: { type: "website", url: "/", siteName: "제때", locale: "ko_KR", title: TITLE, description: DESC },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
