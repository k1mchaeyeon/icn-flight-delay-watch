// 홈 화면 추가용(아이폰 웹 푸시는 홈 화면에 추가한 웹 앱에서만 됨)
import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "제때 · 국내선 지연 정보", short_name: "제때", start_url: "/", display: "standalone",
    background_color: "#ffffff", theme_color: "#ffffff", lang: "ko",
    icons: [{ src: "/apple-icon.png", sizes: "180x180", type: "image/png" }, { src: "/icon.png", sizes: "512x512", type: "image/png" }],
  };
}
