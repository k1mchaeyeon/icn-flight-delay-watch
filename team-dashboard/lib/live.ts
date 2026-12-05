// 실시간 운항(DynamoDB 서빙 표 v8) → 웹 API 응답. 조회 방식과 무관한 순수 함수만 둔다(테스트: lib/live.test.mts).
// 키 형식(민규님 12/5, v8 적재 · 조회 검증 전): pk · sk 문자열
//   V8#BOARD#<IATA3>#<운항일 KST YYYYMMDD>#<O|I> / <UTC 예정시각>#<event_id>   공항 전광판(예정시각 순, 목록 표시용 필드 포함)
//   V8#ALIAS#<운항일 KST YYYYMMDD>#<편명> / <event_id>                         편명 검색(여러 편 가능)
//   V8#EVENT#<event_id> / LATEST                                                운항 상세
//   V8#POSITION#<operation_candidate_id> / LATEST                               위치(상태 · icao24 · 위도 · 경도 · 관측 시각)
// 시각은 UTC ISO 8601. 위치는 상태가 VERIFIED_OBSERVATION 이고 값이 온전할 때만 내려 주고, 아니면 null(카드는 유지).
// 원천 칸 이름은 F 한 곳에 모았다. 확정본이 바뀌면 여기만 고친다.

export const F = {
  flightLabels: "flight_labels", // 편명 목록(문자열 배열)
  scheduledAt: "scheduled_at",
  status: "current_phase",
  regNo: "reported_registration",
  terminal: "terminal_id",
  stand: "fstand_position",
  airport: "airport",
  direction: "direction",
  origin: "origin",
  destination: "destination",
  gate: "gate",
  reports: "airport_source_reports", // [{ <보고 유형>, reported_at }]
  reportType: "report_type", // 보고 유형 칸 이름은 확인 전
  reportedAt: "reported_at",
  operationId: "operation_candidate_id",
  posStatus: "status",
  icao24: "icao24",
  lat: "latitude",
  lon: "longitude",
  observedAt: "observed_at",
} as const;
export const REPORT = { changed: "ESTIMATE_REPORTED", completed: "COMPLETION_REPORTED" } as const;

export type PositionStatus = "VERIFIED_OBSERVATION" | "STALE" | "UNVERIFIED";
export type LivePosition = { lat: number; lon: number; observedAt: string; icao24: string | null };
export type LiveFlight = {
  eventId: string;
  flightNo: string;
  airport: string | null;
  direction: "DEP" | "ARR" | null;
  origin: string | null;
  destination: string | null;
  opsDate: string | null;
  scheduledAt: string | null;
  changedAt: string | null;
  completedAt: string | null;
  status: string | null;
  regNo: string | null;
  gate: string | null;
  terminal: string | null;
  stand: string | null;
  operationId: string | null;
  linkStatus: PositionStatus | null;
  position: LivePosition | null;
};
export type Item = Record<string, unknown>;

/** 우리 API 는 DEP/ARR, 표는 O/I */
export const DIR_CODE = { DEP: "O", ARR: "I" } as const;

export const key = {
  board: (airport: string, opsDate: string, dir: "O" | "I") => `V8#BOARD#${airport}#${opsDate}#${dir}`,
  alias: (opsDate: string, flightNo: string) => `V8#ALIAS#${opsDate}#${flightNo}`,
  event: (eventId: string) => `V8#EVENT#${eventId}`,
  position: (operationId: string) => `V8#POSITION#${operationId}`,
};
export const LATEST = "LATEST";

const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
const numv = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : null);
const STATUS: readonly string[] = ["VERIFIED_OBSERVATION", "STALE", "UNVERIFIED"];

/** BOARD 행 sk(<UTC 예정시각>#<event_id>)에서 event_id. ALIAS 는 sk 가 곧 event_id */
export function eventIdFromSk(sk: unknown): string | null {
  const s = str(sk);
  if (!s) return null;
  const i = s.lastIndexOf("#");
  return i >= 0 ? s.slice(i + 1) || null : s;
}

/** UTC ISO → KST YYYYMMDD */
export const kstDate = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10).replaceAll("-", "");

/** 표의 방향(O/I, 혹은 DEP/ARR) → DEP/ARR */
export function toDir(v: unknown): "DEP" | "ARR" | null {
  const s = str(v)?.toUpperCase();
  return s === "O" || s === "DEP" ? "DEP" : s === "I" || s === "ARR" ? "ARR" : null;
}

/** flight_labels[] 에서 편명 고르기: 찾은 편명이 있으면 그것, 없으면 첫 번째 */
export function pickLabel(labels: unknown, want?: string | null): string | null {
  const xs = Array.isArray(labels) ? labels.map(str).filter((x): x is string => !!x) : [];
  return (want && xs.find((x) => x.toUpperCase() === want.toUpperCase())) || xs[0] || null;
}

/** 보고 목록에서 한 유형의 reported_at. 없거나 서로 다른 값이 둘 이상이면 null */
export function reportedAt(reports: unknown, type: string): string | null {
  if (!Array.isArray(reports)) return null;
  const vals = new Set(reports.filter((r) => r && typeof r === "object" && (r as Item)[F.reportType] === type)
    .map((r) => str((r as Item)[F.reportedAt])).filter((x): x is string => !!x && !Number.isNaN(Date.parse(x))));
  return vals.size === 1 ? [...vals][0] : null;
}

/** 위치 행 → 위치. 상태가 VERIFIED_OBSERVATION 이 아니거나 값이 이상하면 null */
export function toPosition(item: Item | undefined): LivePosition | null {
  if (!item || str(item[F.posStatus]) !== "VERIFIED_OBSERVATION") return null;
  const lat = numv(item[F.lat]), lon = numv(item[F.lon]), observedAt = str(item[F.observedAt]);
  if (lat == null || lon == null || !observedAt || Math.abs(lat) > 90 || Math.abs(lon) > 180 || Number.isNaN(Date.parse(observedAt))) return null;
  return { lat, lon, observedAt, icao24: str(item[F.icao24])?.toLowerCase() ?? null };
}

/**
 * 운항 상세(EVENT LATEST) 또는 전광판 행 → 카드. 위치 행이 있으면 붙인다.
 * want = 편명으로 찾았을 때 그 편명(flight_labels 에서 고를 때 씀)
 */
export function toLiveFlight(eventId: string, item: Item | undefined, pos?: Item, want?: string | null): LiveFlight | null {
  if (!item) return null;
  const flightNo = pickLabel(item[F.flightLabels], want);
  if (!flightNo) return null;
  const scheduledAt = str(item[F.scheduledAt]);
  const ps = str(pos?.[F.posStatus]);
  return {
    eventId, flightNo,
    airport: str(item[F.airport]), direction: toDir(item[F.direction]),
    origin: str(item[F.origin]), destination: str(item[F.destination]),
    opsDate: scheduledAt && !Number.isNaN(Date.parse(scheduledAt)) ? kstDate(scheduledAt) : null,
    scheduledAt,
    changedAt: reportedAt(item[F.reports], REPORT.changed), completedAt: reportedAt(item[F.reports], REPORT.completed),
    status: str(item[F.status]), regNo: str(item[F.regNo]),
    gate: str(item[F.gate]), terminal: str(item[F.terminal]), stand: str(item[F.stand]),
    operationId: str(item[F.operationId]),
    linkStatus: ps && STATUS.includes(ps) ? (ps as PositionStatus) : null,
    position: toPosition(pos),
  };
}

/** 오늘(KST) YYYYMMDD */
export const todayKst = (now = new Date()) => kstDate(now.toISOString());

/** UTC ISO → KST HH:MM */
export const kstHm = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(11, 16);

export const isOpsDate = (s: string | null) => !!s && /^\d{8}$/.test(s);
export const isFlightNo = (s: string | null) => !!s && /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(s);
export const isAirport = (s: string | null) => !!s && /^[A-Z]{3}$/.test(s);
export const isDir = (s: string | null): s is "DEP" | "ARR" => s === "DEP" || s === "ARR";
export const isEventId = (s: string | null) => !!s && /^[A-Za-z0-9._:-]{1,128}$/.test(s);
