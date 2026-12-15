// public/data/*.json 구조 (scripts/export_athena.py 가 만든다)
export type Route = { dep: string; arr: string; flights: number; base: number; late: number; cancelled: number; avg_delay: number };
export type RouteHour = { dep: string; arr: string; h: number; flights: number; base: number; late: number; avg_delay: number; p50: number; p90: number };
export type RouteAirline = { dep: string; arr: string; airline: string; flights: number; base: number; late: number; cancelled: number; avg_delay: number };
export type RouteFlight = { dep: string; arr: string; flight: string; airline: string; flights: number; base: number; late: number; avg_delay: number; rk: number };
export type FlightRow = { dep: string; arr: string; flight: string; base: number; late: number; time: string };
export type Cause = { dep?: string; arr?: string; cause_group: string; late: number };
export type JejuMonth = { dep: string; m: number | null; flights: number; cancelled: number; cancelled_weather: number };
export type History = {
  period: { from: string; to: string };
  routes: Route[]; route_hour: RouteHour[]; route_airline: RouteAirline[]; route_flight: RouteFlight[];
  route_cause: Cause[]; cause_all: Cause[]; jeju_month: JejuMonth[];
  /** 마지막 달에 뜬 편명 전부: 예정 출발 시각(HH:MM)과 지연 기록. 예전 스냅샷엔 없다 */
  flight_list?: FlightRow[];
  airline_last?: { airline: string; last_day: string }[];
  route_arr_delay: { dep: string; arr: string; p50: number; p90: number; flights: number }[];
  /** 마중 카드(route_arr_delay) 기간: 최근 12개월. 없으면 period 와 같음(예전 스냅샷) */
  arr_delay_period?: { from: string; to: string };
};
export type Leg = {
  flight_date: string; reg_no: string; airline_name: string; flight_no: string; dep_airport: string; arr_airport: string;
  dep_sched_at: string; dep_actual_at: string | null; dep_delay_gate_est_min: number | null;
  arr_sched_at: string; arr_actual_at: string | null; prev_flight: string | null; prev_dep_airport: string | null;
  prev_arr_sched_at: string | null; prev_arr_actual_at: string | null; prev_arr_delay_min: number | null;
  sched_turnaround_min: number | null; delay_origin_type: string; carried_delay_min: number | null; dep_status: string | null;
  /** 도착 시각 출처(kac·adsb·estimated). adsb·estimated 면 화면에 (추정) 표시 */
  arr_time_source?: string | null; prev_arr_source?: string | null; is_estimated?: boolean | null;
  /** 출발·도착 예정 시각에 그 공항에 걸려 있던 공항경보('강풍', '강풍,윈드시어'). 없으면 null, 옛 정적 파일엔 칸이 없다 */
  dep_wx_warning?: string | null; arr_wx_warning?: string | null;
};
export type Airports = Record<string, { ko: string; lat: number; lon: number }>;
export type Satellite = { bounds: { west: number; east: number; south: number; north: number }; size: [number, number]; credit: string; img: string };

// 질문별 분석 페이지: /api/questions(RDS 회전 스냅샷 전체 기간) + public/data/questions.json(od·od_period 는 항공정보포털, DB가 안 되면 전체 저장본)
export type Questions = {
  period: { from: string; to: string }; flights: number; late: number; origin_mix: Record<string, number>;
  a_band: { band: string; n: number; prop: number }[]; a_airport: { ap: string; n: number; prop: number }[];
  b_cells: { ap: string; band: string; n: number }[];
  c_len: { hops: number; n: number }[]; c_slack: { bucket: string; n: number; ontime: number }[]; turn_median: number;
  od_period: { from: string; to: string }; od: { dep: string; arr: string; flights: number; base: number; late: number }[];
  /** rds = /api/questions 로 계산한 값, 없으면 questions.json 저장본 */
  source?: "rds"; days?: number;
  /** 회전 여유 × 출발 공항 경보(/api/questions 만, 저장본에는 없음) */
  wx_turn?: WxTurn;
};
/** 회전 여유 구간 × 출발 공항 경보(출발 예정 시각, 윈드시어 포함 모든 종류) → 15분 초과 지연. in_* = 앞 편이 15분 넘게 늦게 온 편 */
export type WxTurn = {
  period: { from: string; to: string };
  cells: { buf: string; warn: boolean; n: number; late: number; in_n: number; in_late: number }[];
};
