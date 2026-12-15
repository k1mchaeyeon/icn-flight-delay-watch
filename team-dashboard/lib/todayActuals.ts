// 오늘 편 실제 출발·도착 보강: 회전 스냅샷(RDS, 매일 03시)에는 오늘 편의 실적이 비어 있어서
// 실시간 표(v8 BOARD 행의 completedAt = 공항공사 완료 보고: 출발 = 이륙, 도착 = 착륙)로 채운다.
// 계산은 회전 잡(glue/jobs/assac-glue-kac-rotation)과 같은 규칙: 게이트 기준 출발 = 이륙 − 13분, 게이트 도착 = 착륙 + 5분,
// 최소 준비 시간 40분, 15분 초과 = 지연, 시작점 분류 v8. 스냅샷에 이미 값이 있는 칸은 덮지 않는다.
import type { Leg } from "./types";

export type Actual = { labels: string[]; airport: string; direction: "DEP" | "ARR"; scheduledAt: string; completedAt: string | null };

const TAXI_OUT = 13, TAXI_IN = 5, MTT = 40, LATE = 15;
const DOMESTIC = new Set(["GMP", "CJU", "PUS", "CJJ", "TAE", "KWJ", "RSU", "USN", "MWX", "HIN", "KUV", "WJU", "YNY", "KPO", "ICN"]);

/** 스냅샷 KST 문자열('2026-12-09 16:25:00.000') → epoch ms */
export const kstMs = (s: string | null) => (s ? Date.parse(`${s.slice(0, 19).replace(" ", "T")}+09:00`) : NaN);
/** epoch ms → 스냅샷과 같은 KST 문자열 */
export const kstStr = (ms: number) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 23).replace("T", " ");
const min = (ms: number) => Math.round(ms / 60000);

function index(acts: Actual[]) {
  const m = new Map<string, number>();
  for (const a of acts) {
    const done = a.completedAt ? Date.parse(a.completedAt) : NaN;
    if (Number.isNaN(done)) continue;
    const t = Date.parse(a.scheduledAt);
    for (const l of a.labels) m.set(`${a.direction}|${a.airport}|${l.toUpperCase()}|${t}`, done);
  }
  return m;
}

export function mergeActuals(legs: Leg[], acts: Actual[]): Leg[] {
  if (!acts.length) return legs;
  const idx = index(acts);
  const touched = new Set<Leg>();
  const out = legs.map((l) => {
    const x = { ...l };
    if (x.dep_actual_at == null) {
      const t = idx.get(`DEP|${x.dep_airport}|${x.flight_no.toUpperCase()}|${kstMs(x.dep_sched_at)}`);
      if (t != null) {
        x.dep_actual_at = kstStr(t);
        x.dep_delay_gate_est_min = min(t - TAXI_OUT * 60000 - kstMs(x.dep_sched_at));
        touched.add(x);
      }
    }
    if (x.arr_actual_at == null) {
      const t = idx.get(`ARR|${x.arr_airport}|${x.flight_no.toUpperCase()}|${kstMs(x.arr_sched_at)}`);
      if (t != null) { x.arr_actual_at = kstStr(t); x.arr_time_source = "kac"; x.is_estimated = false; touched.add(x); }
    }
    return x;
  });
  // 앞 편 도착 → 이 편의 앞 편 칸·넘어온 지연·시작점 분류
  const byReg = new Map<string, Leg[]>();
  out.forEach((l) => byReg.set(l.reg_no, [...(byReg.get(l.reg_no) ?? []), l]));
  for (const rows of byReg.values()) {
    rows.sort((a, b) => kstMs(a.dep_sched_at) - kstMs(b.dep_sched_at));
    rows.forEach((l, i) => {
      const prev = i > 0 && l.prev_flight && rows[i - 1].flight_no === l.prev_flight ? rows[i - 1] : null;
      if (prev && l.prev_arr_actual_at == null && prev.arr_actual_at) {
        l.prev_arr_actual_at = prev.arr_actual_at;
        l.prev_arr_delay_min = min(kstMs(prev.arr_actual_at) - kstMs(l.prev_arr_sched_at ?? prev.arr_sched_at));
        touched.add(l);
      }
      if (touched.has(l)) classify(l);
    });
  }
  return out;
}

/** 회전 잡 add_delay_origin(v8)과 같은 분류. 출발 실적이 없으면 손대지 않는다 */
function classify(l: Leg) {
  const d = l.dep_delay_gate_est_min;
  if (d == null) return;
  const hasPrev = !!l.prev_flight && l.prev_arr_actual_at != null;
  const carried = hasPrev ? Math.max(0, min(kstMs(l.prev_arr_actual_at) + (TAXI_IN + MTT) * 60000 - kstMs(l.dep_sched_at))) : null;
  l.carried_delay_min = carried;
  if (d <= LATE) { l.delay_origin_type = "not_delayed"; return; }
  if (!l.prev_flight) { l.delay_origin_type = "first_leg"; return; }
  if (!hasPrev) { l.delay_origin_type = "unknown"; return; }
  const prevLate = (l.prev_arr_delay_min ?? 0) + TAXI_IN > LATE || (carried! > 0 && d - carried! <= LATE);
  const prevIntl = !!l.prev_dep_airport && !DOMESTIC.has(l.prev_dep_airport);
  l.delay_origin_type = prevLate ? (prevIntl ? "external" : "propagated") : "new_origin";
}
