// 아시아나항공은 2026-12-17 대한항공에 합병돼 OZ 편명이 모두 KE로 바뀌었다.
// 화면에는 아시아나를 따로 두지 않고 대한항공으로 합쳐 보인다(팀 저장소 #128과 같은 코드).
// 원천 기록(편명 OZ8901 등)은 그대로 두고, 항공사 이름과 항공사별 집계만 바꾼다.
import type { History, RouteAirline } from "./types";

const MERGED: Record<string, string> = { 아시아나항공: "대한항공", 아시아나: "대한항공" };

/** 화면에 보일 항공사 이름(합병된 항공사는 합병한 항공사로) */
export const airlineName = (name: string) => MERGED[name] ?? name;

/** 노선×항공사 집계를 합친다: 편수·기준편·지연·결항은 더하고, 평균 지연은 기준편 수로 가중 평균 */
function mergeRouteAirline(rows: RouteAirline[]): RouteAirline[] {
  const out = new Map<string, RouteAirline>();
  for (const r of rows) {
    const airline = airlineName(r.airline);
    const key = `${r.dep}\u0000${r.arr}\u0000${airline}`;
    const a = out.get(key);
    if (!a) { out.set(key, { ...r, airline }); continue; }
    const base = a.base + r.base;
    const avg = base > 0 ? (a.avg_delay * a.base + r.avg_delay * r.base) / base : a.avg_delay;
    out.set(key, {
      ...a, flights: a.flights + r.flights, base, late: a.late + r.late, cancelled: a.cancelled + r.cancelled,
      avg_delay: Math.round(avg * 10) / 10,
    });
  }
  return [...out.values()];
}

/** 과거 통계의 항공사 칸을 합병 기준으로 바꾼다. 합칠 항공사가 없으면 받은 객체를 그대로 돌려준다 */
export function mergeAirlines(h: History): History {
  const hit = h.route_airline.some((r) => r.airline in MERGED) || h.route_flight.some((r) => r.airline in MERGED)
    || (h.airline_last ?? []).some((r) => r.airline in MERGED);
  if (!hit) return h;
  const last = new Map<string, string>();
  for (const r of h.airline_last ?? []) {
    const a = airlineName(r.airline), prev = last.get(a);
    if (!prev || r.last_day > prev) last.set(a, r.last_day);
  }
  return {
    ...h,
    route_airline: mergeRouteAirline(h.route_airline),
    route_flight: h.route_flight.map((r) => (r.airline in MERGED ? { ...r, airline: airlineName(r.airline) } : r)),
    ...(h.airline_last ? { airline_last: [...last].map(([airline, last_day]) => ({ airline, last_day })) } : {}),
  };
}
