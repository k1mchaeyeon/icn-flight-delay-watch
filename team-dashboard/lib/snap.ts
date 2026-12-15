// 팀 서버 API(/api/*) 대신 저장해 둔 사본(public/snapshot/*.json)을 읽는다.
// 사본은 scripts/snapshot.mjs 가 팀 대시보드 공개 주소에서 한 번 받아 만든다.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** public/ 아래 파일 경로에 배포 경로를 붙인다 ("/data/x.json" → "/airport/data/x.json") */
export const asset = (p: string) => BASE + p;

/** 팀 API 주소 → 저장본 파일 이름. snapshot.mjs 도 같은 규칙을 쓴다 */
export function snapName(url: string): string {
  const u = new URL(url, "http://x");
  const q = u.searchParams;
  switch (u.pathname) {
    case "/api/rotation": return q.get("d") ? `rotation_${q.get("d")}` : "rotation_days";
    case "/api/portal": return `portal_${q.get("kind")}`;
    case "/api/history": return `history_${q.get("target") ?? "preview"}`;
    case "/api/questions": return "questions";
    case "/api/analysis": return `analysis_${q.get("dep")}_${q.get("arr")}_${q.get("metric") ?? "previous_delay"}`;
    default: throw new Error(`저장본이 없는 주소: ${url}`);
  }
}

/** 팀 API 주소를 저장본 주소로 바꾼다 */
export const api = (url: string) => asset(`/snapshot/${snapName(url)}.json`);

/** 개인 사이트 정적 사본 표시: 실시간 위치·알림·예측 서버 호출을 끈다 */
export const SNAP = true;
