// 질문별 분석 페이지 숫자를 회전 테이블(하루 1행 JSON) 행에서 바로 계산한다.
// 처음 만든 public/data/questions.json(11/18~27)과 같은 정의를 쓴다. 노선별 지연률(od)은 항공정보포털 자료라 여기서 계산하지 않는다.
import type { Leg, Questions, WxTurn } from "@/lib/types";

export type LiveQuestions = Omit<Questions, "od" | "od_period"> & { days: number; source: "rds" };

const LATE = 15;
const isLate = (r: Leg) => (r.dep_delay_gate_est_min ?? 0) > LATE;
const BANDS = ["~08시", "09~11시", "12~14시", "15~17시", "18시~"] as const;
const band = (r: Leg) => {
  const h = +r.dep_sched_at.slice(11, 13);
  return h < 9 ? BANDS[0] : h < 12 ? BANDS[1] : h < 15 ? BANDS[2] : h < 18 ? BANDS[3] : BANDS[4];
};
const SLACK = ["40분 미만", "40~49분", "50~59분", "60~79분", "80분 이상"] as const;
const slack = (m: number) => (m < 40 ? SLACK[0] : m < 50 ? SLACK[1] : m < 60 ? SLACK[2] : m < 80 ? SLACK[3] : SLACK[4]);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
};

// 회전 여유 × 출발 공항 경보: 앞 편이 내린 공항(= 이 편 출발 공항)에 출발 예정 시각 경보가 있었나, 준비 시간이 짧았나.
// 구간: 40분 이하 / 40분 초과 60분 미만 / 60분 이상(12/7 멘토링: "45~55분"은 41~44분을 빼먹은 것처럼 보여 이름을 바꿈).
// 12/7 분석(04_문서/발표소재/차별점분석_1207.md)과 숫자 같음: 그 기간 스케줄에 41~44·56~59분 편이 없음
export const TURN = ["40분 이하", "40분 초과 60분 미만", "60분 이상"] as const;
export const turnBucket = (m: number) => (m <= 40 ? TURN[0] : m < 60 ? TURN[1] : TURN[2]);
const hasWarn = (r: Leg) => !!(r.dep_wx_warning ?? "").trim();

/** 경보 기록이 있는 날(경보 수집 시작 뒤)부터, 앞 편이 있고 준비 시간 15~240분인 편 */
export function computeWxTurn(days: string[], byDay: Record<string, Leg[]>): WxTurn | null {
  const covered = days.filter((d) => byDay[d].some((r) => r.dep_wx_warning != null || r.arr_wx_warning != null));
  if (!covered.length) return null;
  const from = covered[0];
  const use = days.filter((d) => d >= from);
  const m = new Map<string, WxTurn["cells"][number]>();
  for (const k of TURN) for (const warn of [false, true]) m.set(`${k}|${warn}`, { buf: k, warn, n: 0, late: 0, in_n: 0, in_late: 0 });
  use.flatMap((d) => byDay[d]).forEach((r) => {
    const t = r.sched_turnaround_min;
    if (!r.prev_flight || t == null || t < 15 || t > 240 || r.dep_delay_gate_est_min == null) return;
    const x = m.get(`${turnBucket(t)}|${hasWarn(r)}`)!;
    x.n++; if (isLate(r)) x.late++;
    if ((r.prev_arr_delay_min ?? 0) > LATE) { x.in_n++; if (isLate(r)) x.in_late++; }
  });
  return { period: { from, to: use[use.length - 1] }, cells: [...m.values()] };
}

/** 출발 기록이 80% 넘게 찬 날만 분석에 넣는다(오늘처럼 덜 찬 날은 뺀다). 출발 전 탭 기본 비행일과 같은 기준 */
export const isFullDay = (rows: Leg[]) => rows.length > 0 && rows.filter((r) => r.dep_actual_at).length > rows.length * 0.8;

export function computeQuestions(byDay: Record<string, Leg[]>): LiveQuestions | null {
  const days = Object.keys(byDay).filter((d) => isFullDay(byDay[d])).sort();
  if (!days.length) return null;
  const L = days.flatMap((d) => byDay[d]);
  const late = L.filter(isLate);

  const origin_mix: Record<string, number> = {};
  late.forEach((r) => { origin_mix[r.delay_origin_type] = (origin_mix[r.delay_origin_type] ?? 0) + 1; });

  // 앞 비행기 영향: 늦은 편 중 첫 편·앞 편 기록 없음(first_leg·unknown)을 빼고, propagated·external 비율
  const prop = (r: Leg) => r.delay_origin_type === "propagated" || r.delay_origin_type === "external";
  const blame = late.filter((r) => r.delay_origin_type !== "first_leg" && r.delay_origin_type !== "unknown");
  const tally = (key: (r: Leg) => string) => {
    const m = new Map<string, { n: number; prop: number }>();
    blame.forEach((r) => { const k = key(r), x = m.get(k) ?? { n: 0, prop: 0 }; x.n++; if (prop(r)) x.prop++; m.set(k, x); });
    return m;
  };
  const bandMap = tally(band);
  const a_band = BANDS.map((b) => ({ band: b, ...(bandMap.get(b) ?? { n: 0, prop: 0 }) }));
  const a_airport = [...tally((r) => r.dep_airport).entries()].map(([ap, x]) => ({ ap, ...x })).sort((a, b) => b.n - a.n);

  // 지연 시작: 그 편에서 처음 늦은(new_origin) 편의 공항 × 시간대
  const starts = late.filter((r) => r.delay_origin_type === "new_origin");
  const cells = new Map<string, { ap: string; band: string; n: number }>();
  starts.forEach((r) => { const k = `${r.dep_airport}|${band(r)}`, x = cells.get(k) ?? { ap: r.dep_airport, band: band(r), n: 0 }; x.n++; cells.set(k, x); });
  const b_cells = [...cells.values()].sort((a, b) => (a.ap === b.ap ? BANDS.indexOf(a.band as never) - BANDS.indexOf(b.band as never) : a.ap < b.ap ? -1 : 1));

  // 지연 전파 길이: 처음 늦은 편 뒤로 같은 기체·같은 날 propagated 로 늦은 편이 몇 편 이어졌나(3편 이상은 묶음)
  const byReg = new Map<string, Leg[]>();
  L.forEach((r) => { const k = `${r.flight_date}|${r.reg_no}`; byReg.set(k, [...(byReg.get(k) ?? []), r]); });
  const hops = [0, 0, 0, 0];
  byReg.forEach((legs) => {
    legs.sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1));
    legs.forEach((r, i) => {
      if (r.delay_origin_type !== "new_origin" || !isLate(r)) return;
      let h = 0;
      for (const nx of legs.slice(i + 1)) { if (nx.delay_origin_type === "propagated" && isLate(nx)) h++; else break; }
      hops[Math.min(h, 3)]++;
    });
  });
  const c_len = hops.map((n, h) => ({ hops: h, n }));

  // 준비 시간별: 앞 편이 15분 넘게 늦게 도착한 편 중 제때(15분 이하) 뜬 편
  const sl = new Map<string, { n: number; ontime: number }>();
  L.forEach((r) => {
    if (r.prev_arr_delay_min == null || r.prev_arr_delay_min <= LATE || r.sched_turnaround_min == null) return;
    const k = slack(r.sched_turnaround_min), x = sl.get(k) ?? { n: 0, ontime: 0 };
    x.n++; if (!isLate(r)) x.ontime++; sl.set(k, x);
  });
  const c_slack = SLACK.map((b) => ({ bucket: b, ...(sl.get(b) ?? { n: 0, ontime: 0 }) }));
  const turn_median = median(L.map((r) => r.sched_turnaround_min).filter((m): m is number => m != null));

  return {
    period: { from: days[0], to: days[days.length - 1] }, days: days.length, source: "rds",
    flights: L.length, late: late.length, origin_mix, a_band, a_airport, b_cells, c_len, c_slack, turn_median,
    wx_turn: computeWxTurn(days, byDay) ?? undefined,
  };
}
