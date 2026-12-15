// 전광판에서 고른 편 아래 한 줄: 직전 운항이 어떻게 됐는지, 왜 늦었는지.
// 직전 운항 도착 기록이 없으면 '제때 도착'이라고 쓰지 않는다(12/14 KE1075: 앞 편 KE1844가 출발 전인데 '제때 도착했어요'로 보임).
import type { Leg } from "./types";
import { dur, estTag, hm } from "./words.ts";

/** prev = 같은 비행기의 바로 앞 줄. 회전 테이블의 앞 편과 다르면 쓰지 않는다. now = 지금 시각(KST 'YYYY-MM-DD HH:MM') */
export function prevReason(l: Leg, prev: Leg | null, now: string): string {
  const d = l.dep_delay_gate_est_min, late = d != null && d > 15;
  if (!l.prev_flight) return late ? "오늘 이 비행기의 첫 비행인데 늦어졌어요" : "오늘 이 비행기의 첫 비행이에요";
  const name = `직전 운항(${l.prev_flight})`;
  const p = prev?.flight_no === l.prev_flight ? prev : null;
  const arr = l.prev_arr_actual_at ?? p?.arr_actual_at ?? null;

  if (!arr) {
    if (l.dep_actual_at || late) return `${name} 도착 기록이 없어요`;
    const eta = p?.arr_sched_at ?? l.prev_arr_sched_at, etaText = eta ? ` · ${hm(eta)} 도착 예정` : "";
    if (!p) return `${name} 도착 기록이 아직 없어요${etaText}`;
    if (p.dep_status && /결항|취소/.test(p.dep_status)) return `${name}이 결항됐어요`;
    if (p.dep_actual_at) return `${name}이 오는 중이에요${etaText}`;
    // 예정 시각이 지났는데 기록이 없으면 출발했는지 알 수 없다
    const state = now < p.dep_sched_at.slice(0, 16) ? "이 아직 출발 전이에요" : " 출발 기록이 아직 없어요";
    return `${name}${state} · ${hm(p.dep_sched_at)} 출발 예정${etaText}`;
  }
  // 실시간으로 도착만 확인되고 지연 계산은 아직인 편: 시각만 알린다
  const pd = l.prev_arr_delay_min;
  if (pd == null) return `${name}이 ${hm(arr)}에 도착했어요`;

  const carried = (l.carried_delay_min ?? 0) > 0 && ["propagated", "external"].includes(l.delay_origin_type);
  if (late && carried) return pd > 5 ? `${name}이 ${dur(pd)} 늦게 도착했어요${estTag(l.prev_arr_source)}`
    : `${name}은 제때 왔지만 준비 시간이 짧아 ${dur(l.carried_delay_min ?? 0)} 밀렸어요`;
  if (late) return pd > 5 ? `${name}은 ${dur(pd)} 늦게 왔지만, 주로 이 편에서 늦어졌어요` : "직전 운항은 제때 왔어요. 이 편에서 늦어졌어요";
  return `${name}이 ${pd > 5 ? `${dur(pd)} 늦게` : "제때"} 도착했어요`;
}
