// 오늘 편: 아침 회전 스냅샷(03시)에는 실제 출발·도착이 없고, 도착 예정이 실시간 운항과 다를 때가 있다(12/10 7C123: 스냅샷 15:50, 실시간 14:55).
// 실시간 운항(v8 EVENT)의 출발 완료·도착 예정·도착 완료가 있으면 그 값으로 덮어 지도·전광판 시각을 맞춘다. 없으면 그대로.
import type { Leg } from "./types";
import type { LiveFlight } from "./live";

/** UTC ISO → 회전 기록과 같은 KST 문자열(YYYY-MM-DD HH:MM:SS.000) */
export const kstLegTime = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 19) + ".000";

export function applyLive(r: Leg, flights: LiveFlight[]): Leg {
  const dep = flights.find((f) => f.direction === "DEP" && f.airport === r.dep_airport);
  const arr = flights.find((f) => f.direction === "ARR" && f.airport === r.arr_airport);
  if (!dep && !arr) return r;
  return {
    ...r,
    dep_actual_at: r.dep_actual_at ?? (dep?.completedAt ? kstLegTime(dep.completedAt) : null),
    arr_sched_at: arr?.scheduledAt ? kstLegTime(arr.scheduledAt) : r.arr_sched_at,
    arr_actual_at: r.arr_actual_at ?? (arr?.completedAt ? kstLegTime(arr.completedAt) : null),
  };
}

/** 지도에 실시간 위치가 없을 때 왜 없는지(12/10: 이미 착륙한 편에 '실시간 위치 없음'이 떠서 고장처럼 보임)
 *  live = 위치 있음, landed = 도착함, before = 아직 출발 전, lost = 비행 중인데 위치 없음, replay = 오늘이 아닌 날(시각 재생) */
export type PosState = "live" | "landed" | "before" | "lost" | "replay";
export function posState(r: Leg, hasPos: boolean, isToday: boolean): PosState {
  if (hasPos) return "live";
  if (!isToday) return "replay";
  if (r.arr_actual_at) return "landed";
  if (!r.dep_actual_at) return "before";
  return "lost";
}
