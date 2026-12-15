// 전체 비행기 지도에서 한 편이 떠 있는 시간 [이륙, 착륙](분). 그릴 수 없으면 null
import type { Leg } from "./types";
import { mins } from "./words.ts";

/** 오늘 편은 아직 착륙 기록이 없으므로 착륙 = 도착 예정 + 출발 지연으로 본다 */
export function airTime(l: Leg, today: boolean): [number, number] | null {
  const dep = mins(l.dep_actual_at), sched = mins(l.arr_sched_at);
  const arr = mins(l.arr_actual_at) ?? (today && sched != null ? sched + Math.max(0, l.dep_delay_gate_est_min ?? 0) : null);
  return dep == null || arr == null || arr <= dep ? null : [dep, arr];
}
