// 팀 대시보드 공개 주소에서 화면이 읽는 API 응답을 모두 받아 public/snapshot/ 에 저장한다.
// 파일 이름 규칙은 lib/snap.ts 의 snapName 과 같다.
//   node scripts/snapshot.mjs            (TEAM_URL 로 다른 주소를 줄 수 있다)
import { mkdir, readFile, writeFile } from "node:fs/promises";

const TEAM = process.env.TEAM_URL ?? "http://assac-alb-1616261908.ap-northeast-2.elb.amazonaws.com";
const OUT = new URL("../public/snapshot/", import.meta.url);
await mkdir(OUT, { recursive: true });

async function save(path, name) {
  const r = await fetch(TEAM + path);
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  const body = await r.json();
  await writeFile(new URL(`${name}.json`, OUT), JSON.stringify(body));
  console.log(`${name}.json  ← ${path}`);
  return body;
}

const { days } = await save("/api/rotation", "rotation_days");
for (const d of days) await save(`/api/rotation?d=${d}`, `rotation_${d}`);
const hs = await save("/api/history?target=serving", "history_serving");
const hp = await save("/api/portal?kind=history", "portal_history");
await save("/api/portal?kind=od", "portal_od");
await save("/api/portal?kind=wx_impact", "portal_wx_impact");
await save("/api/questions", "questions");

// 분석 카드: 화면에서 고를 수 있는 노선(과거 통계의 출발·도착 조합) × 3가지 지표
const AP = JSON.parse(await readFile(new URL("../public/data/airports.json", import.meta.url), "utf8"));
const local = JSON.parse(await readFile(new URL("../public/data/history.json", import.meta.url), "utf8"));
const code = (ko) => Object.entries(AP).find(([, a]) => a.ko === ko)?.[0];
const pairs = new Set([hs, hp, local].flatMap((h) => h.routes.map((r) => `${code(r.dep)}_${code(r.arr)}`)));
for (const p of pairs) {
  const [dep, arr] = p.split("_");
  if (dep === "undefined" || arr === "undefined") throw new Error(`공항 코드를 못 찾음: ${p}`);
  for (const metric of ["previous_delay", "turnaround", "delay_origin"]) {
    await save(`/api/analysis?${new URLSearchParams({ dep, arr, metric })}`, `analysis_${dep}_${arr}_${metric}`);
  }
}

const now = new Date();
const kst = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
await writeFile(new URL("meta.json", OUT), JSON.stringify({ saved_at_kst: kst, rotation_days: days }));
console.log(`저장 시각(KST) ${kst}`);
