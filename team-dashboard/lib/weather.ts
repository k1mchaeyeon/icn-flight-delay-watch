// 공항경보(기상청 공항기상 특보) → 승객에게 보여 줄 말
// 영향 수치: 항공정보포털 국내선 출발편, 같은 공항·같은 달에서 경보가 있던 날과 없던 날의 지연율·결항률 차이(%p)
// 아래 값은 빌드에 넣은 저장본(2022.5~2026.10). 화면이 /api/portal?kind=wx_impact(매일 05시 Airflow가 갱신)를 받으면 setWxImpact로 바꾼다
import type { Leg } from "@/lib/types";

let WX_PERIOD = "2022.5~2026.10";
const IMPACT: Record<string, { delay: number; cancel: number } | undefined> = {
  강풍: { delay: 12.0, cancel: 6.7 },
  저시정: { delay: 11.2, cancel: 0.9 },
  뇌우: { delay: 7.5, cancel: 1.4 },
};
export type WxImpactPayload = { period: { from: string; to: string }; impact: Record<string, { delay: number; cancel: number }> };
/** "2022-05" → "2022.5" */
const ym = (s: string) => `${s.slice(0, 4)}.${+s.slice(5, 7)}`;
/** RDS 스냅샷 값으로 바꾼다. 모양이 안 맞으면 저장본 그대로(false) */
export function setWxImpact(x: unknown): boolean {
  const p = x as WxImpactPayload;
  if (!p?.period?.from || !p?.period?.to || !p.impact || typeof p.impact !== "object") return false;
  const ok = Object.values(p.impact).every((v) => typeof v?.delay === "number" && typeof v?.cancel === "number");
  if (!ok) return false;
  for (const [k, v] of Object.entries(p.impact)) IMPACT[k] = { delay: v.delay, cancel: v.cancel };
  WX_PERIOD = `${ym(p.period.from)}~${ym(p.period.to)}`;
  return true;
}
// 화면에 보여 줄 경보 종류 = 영향을 실제로 잰 것만, 많이 흔들리는 순서(수치가 큰 것 먼저).
// 윈드시어·저운고는 데이터(dep_wx_warning·arr_wx_warning)에는 남기지만 잰 영향이 없어 화면에 내지 않는다.
const SHOWN = ["강풍", "저시정", "뇌우"];

/** 경보 칸('강풍,윈드시어')에서 화면에 보여 줄 종류만 골라 순서대로. 배지·영향 줄·전광판·도미노가 모두 이것을 쓴다 */
export const wxLabels = (s: string | null | undefined) =>
  (s ?? "").split(",").map((x) => x.trim()).filter((x) => SHOWN.includes(x)).sort((a, b) => SHOWN.indexOf(a) - SHOWN.indexOf(b));

export function wxImpact(label: string) {
  const x = IMPACT[label];
  return x
    ? `이런 날은 같은 공항 평소보다 지연 +${x.delay.toFixed(1)}%p, 결항 +${x.cancel.toFixed(1)}%p 높았어요(${WX_PERIOD})`
    : "";
}

export type WxAlert = { side: "dep" | "arr"; airport: string; label: string };
/** 한 편의 출발·도착 공항경보를 한 줄씩(출발 먼저) */
export function wxAlerts(leg: Leg): WxAlert[] {
  return [
    ...wxLabels(leg.dep_wx_warning).map((label) => ({ side: "dep" as const, airport: leg.dep_airport, label })),
    ...wxLabels(leg.arr_wx_warning).map((label) => ({ side: "arr" as const, airport: leg.arr_airport, label })),
  ];
}

/** ?wxdemo=1 시연용: 고른 편의 출발 공항에 앞뒤 3시간 강풍경보가 걸린 것처럼 그 공항 출발편에 넣는다(보여 줄 경보가 이미 있으면 그대로) */
export function withDemoWarning(rows: Leg[], picked: Leg): Leg[] {
  const t = Date.parse(picked.dep_sched_at.replace(" ", "T"));
  const near = (x: Leg) => x.dep_airport === picked.dep_airport && Math.abs(Date.parse(x.dep_sched_at.replace(" ", "T")) - t) <= 3 * 3600e3;
  return rows.map((x) => (near(x) && !wxLabels(x.dep_wx_warning).length ? { ...x, dep_wx_warning: x.dep_wx_warning ? `${x.dep_wx_warning},강풍` : "강풍" } : x));
}
