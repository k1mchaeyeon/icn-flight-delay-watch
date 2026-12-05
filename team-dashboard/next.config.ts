import type { NextConfig } from "next";

// 개인 사이트용 정적 사본: 서버 API 없이 public/snapshot/*.json 을 읽는다.
// 올릴 경로는 BASE_PATH 하나로 정한다(scripts/build.sh 가 site/ 아래 같은 이름 폴더에 결과를 복사).
const basePath = process.env.BASE_PATH ?? "/airport";
const config: NextConfig = {
  agentRules: false,
  output: "export",
  basePath,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
export default config;
