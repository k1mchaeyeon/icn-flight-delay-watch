// 도착 예정이 비어 있는 편(12/10 7C126: 마지막 편들이 아침 스냅샷에 도착 예정 없음): 0(자정)으로 계산하면 '00:00'·음수 시각이 나온다.
// 같은 날 같은 노선 편들의 예정 비행 시간(도착 예정 − 출발 예정) 중앙값을 출발(예상) 시각에 더해 추정한다. 같은 노선 편이 없으면 null.
import type { Leg } from "./types";
import { mins } from "./words.ts";

export function arrEstimate(r: Leg, day: Leg[]): number | null {
  const own = mins(r.arr_sched_at);
  if (own != null) return own;
  const blocks = day.filter((x) => x.dep_airport === r.dep_airport && x.arr_airport === r.arr_airport && x.arr_sched_at && x.dep_sched_at)
    .map((x) => { let b = mins(x.arr_sched_at)! - mins(x.dep_sched_at)!; if (b < 0) b += 1440; return b; })
    .filter((b) => b > 0 && b < 300).sort((a, b) => a - b);
  if (!blocks.length) return null;
  const block = blocks[Math.floor(blocks.length / 2)];
  const dep = mins(r.dep_actual_at || r.dep_sched_at);
  if (dep == null) return null;
  const late = r.dep_actual_at ? 0 : Math.max(0, r.dep_delay_gate_est_min ?? 0);
  return dep + late + block;
}
