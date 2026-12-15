// 예약 탭 편명 칸: 쓴 편명으로 노선·예정 시각·지연 기록을 찾는다(테스트: lib/flightLookup.test.mts)
import type { FlightRow } from "./types";

/** "ke 1360", "KE-1360" → "KE1360" */
export const normFlight = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** 고른 노선에 그 편명이 있으면 그 줄, 없으면 다른 노선 중 기록이 가장 많은 줄 */
export function findFlight(list: FlightRow[] | undefined, no: string, dep: string, arr: string): FlightRow | null {
  const rows = (list ?? []).filter((x) => x.flight === no);
  return rows.find((x) => x.dep === dep && x.arr === arr) ?? rows.reduce<FlightRow | null>((a, b) => (!a || b.base > a.base ? b : a), null);
}

export const hhmm = (t: string) => ({ h: +t.slice(0, 2), m: +t.slice(3, 5) });
