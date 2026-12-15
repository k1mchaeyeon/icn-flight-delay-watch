// 실시간 운항(DynamoDB 서빙 표 v8) → 웹 API 응답. 조회 방식과 무관한 순수 함수만 둔다(테스트: lib/live.test.mts).
// 키 형식(민규님 12/5, v8 적재 · 조회 검증 전): pk · sk 문자열
//   V8#BOARD#<IATA3>#<운항일 KST YYYYMMDD>#<O|I> / <UTC 예정시각>#<event_id>   공항 전광판(예정시각 순, 목록 표시용 필드 포함)
//   V8#ALIAS#<운항일 KST YYYYMMDD>#<편명> / <event_id>                         편명 검색(여러 편 가능)
//   V8#EVENT#<event_id> / LATEST                                                운항 상세
//   V8#POSITION#<operation_candidate_id> / LATEST                               위치(상태 · icao24 · 위도 · 경도 · 관측 시각)
// 시각은 UTC ISO 8601. 위치는 상태가 VERIFIED_OBSERVATION · OBSERVED_LINK_CANDIDATE(현재 위치) 또는 LAST_OBSERVED_NOT_CURRENT(마지막 관측,
// 현재 위치 아님)이고, 위치 행의 operation_id 가 운항의 operation_candidate_id 와 같고, 좌표가 온전할 때만 내려 준다. 아니면 null(카드는 유지).
// 원천 칸 이름은 F 한 곳에 모았다. 확정본이 바뀌면 여기만 고친다.
// 12/9 F-01 연동 계약 rev23 반영: HEAD generation 기준 행 거르기(generation 불일치 · deleted · expiresAtMs 지남 제외),
// Query 페이지 이어 읽기, ALIAS 는 eventPk/eventSk, ACTIVE·POSITION 등은 document 안 칸, 보고 유형은 report_type 없으면 reported_at_meaning.
// 12/11 rev25: POSITION 에 ESTIMATED_POSITION(마지막 실측 기준 현재 위치 추정) 추가. 필수값(좌표·basis_observation_id·basis_observed_at·
// estimated_at·valid_until)이 다 있을 때만 쓰고, observed_at 을 요구하거나 만들지 않는다. 숨기는 시각 = min(expiresAtMs, valid_until),
// 그 시각부터 숨김(논리 만료). LIVE_POSITION_ESTIMATE=1 일 때만 켠다(기본 꺼짐 → 추정 행은 전처럼 위치 없음).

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
  reportType: "report_type",
  reportMeaning: "reported_at_meaning", // report_type 이 없을 때 보는 칸(rev23)
  reportedAt: "reported_at",
  operationId: "operation_candidate_id",
  posStatus: "status",
  posOperationId: "operation_id", // 위치 행 document 의 운항 ID(= EVENT 의 operation_candidate_id)
  icao24: "icao24",
  lat: "latitude",
  lon: "longitude",
  observedAt: "observed_at",
  basisObservationId: "basis_observation_id", // 이하 ESTIMATED_POSITION(rev25)
  basisObservedAt: "basis_observed_at",
  estimatedAt: "estimated_at",
  validUntil: "valid_until",
  motionBasis: "motion_basis",
  uncertaintyNm: "horizontal_uncertainty_nm",
} as const;
export const REPORT = { changed: "ESTIMATE_REPORTED", completed: "COMPLETION_REPORTED" } as const;

// 지도 점(12/9 민규님): VERIFIED_OBSERVATION · OBSERVED_LINK_CANDIDATE(ADS-B 관측을 운항편에 연결한 후보) = 현재 위치.
// LAST_OBSERVED_NOT_CURRENT = 마지막 관측이지 현재 위치가 아님(rev23) → 흐린 점으로 구분. 그 밖의 상태는 점 없음
// ESTIMATED_POSITION = 마지막 수신 실측에 근거한 현재 위치 추정(rev25) → 현재 위치로 그리되 '추정'으로 표시
export type PositionStatus = "VERIFIED_OBSERVATION" | "OBSERVED_LINK_CANDIDATE" | "ESTIMATED_POSITION" | "LAST_OBSERVED_NOT_CURRENT" | "STALE" | "UNVERIFIED";
export type PinStatus = "VERIFIED_OBSERVATION" | "OBSERVED_LINK_CANDIDATE" | "ESTIMATED_POSITION" | "LAST_OBSERVED_NOT_CURRENT";
export type PositionEstimate = {
  basisObservationId: string;
  basisObservedAt: string; // 추정의 근거가 된 실측 시각
  estimatedAt: string; // 추정 좌표의 시각
  validUntil: string;
  motionBasis: string | null; // 있을 때만
  uncertaintyNm: number | null; // 있을 때만(해리)
};
/** observedAt: 실측 시각(추정이면 null). hideAtMs: 이 시각부터 화면에서 뺀다(expiresAtMs, 추정이면 valid_until 과 더 이른 쪽) */
export type LivePosition = {
  lat: number; lon: number; observedAt: string | null; icao24: string | null; status: PinStatus; current: boolean;
  hideAtMs: number | null; estimate: PositionEstimate | null;
};
export type PositionOpts = { nowMs?: number; estimate?: boolean };
/** 추정 위치 스위치(rev25 운영 전환: 꺼 두고 실측부터 확인, 장애 시 추정만 끔) */
export const estimateEnabled = () => process.env.LIVE_POSITION_ESTIMATE === "1";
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
  control: () => "V8#CONTROL",
};
export const LATEST = "LATEST";
export const HEAD = "HEAD";
const EVENT_PREFIX = "V8#EVENT#";

const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
const numv = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : null);
const STATUS: readonly string[] = ["VERIFIED_OBSERVATION", "OBSERVED_LINK_CANDIDATE", "ESTIMATED_POSITION", "LAST_OBSERVED_NOT_CURRENT", "STALE", "UNVERIFIED"];
const OBSERVED_PIN: readonly string[] = ["VERIFIED_OBSERVATION", "OBSERVED_LINK_CANDIDATE", "LAST_OBSERVED_NOT_CURRENT"];
const CURRENT: readonly string[] = ["VERIFIED_OBSERVATION", "OBSERVED_LINK_CANDIDATE", "ESTIMATED_POSITION"];
const isoOk = (s: string | null): s is string => !!s && !Number.isNaN(Date.parse(s));

/** generation 값(문자열·숫자 모두) → 문자열 */
export const genOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(v) : str(v));

/** 행을 화면에 써도 되나: HEAD 와 같은 generation, deleted 아님, expiresAtMs 가 지나지 않음(TTL 물리 삭제를 기다리지 않음) */
export function isLive(item: Item | undefined, generation: string, nowMs: number): item is Item {
  if (!item) return false;
  if (genOf(item.generation) !== generation) return false;
  if (item.deleted === true) return false;
  const exp = numv(item.expiresAtMs);
  return exp == null || exp > nowMs;
}

/** ACTIVE·POSITION·ROTATION·WX·AGG 는 칸이 document 안에 있다. 위 칸을 그대로 두고 document 칸을 덧붙인 행.
 *  운영 표(v8)는 document 를 JSON 문자열(S)로 저장하므로 문자열이면 풀어서 붙인다 */
export function flat(item: Item | undefined): Item | undefined {
  let d = item?.document;
  if (typeof d === "string") {
    try { d = JSON.parse(d); } catch { return item; }
  }
  return item && d && typeof d === "object" && !Array.isArray(d) ? { ...item, ...(d as Item) } : item;
}

/** ALIAS 행 → 가리키는 EVENT 의 event_id(eventPk/eventSk). 없으면 sk(= event_id) */
export function aliasEventId(row: Item): string | null {
  const pk = str(row.eventPk), sk = str(row.eventSk);
  if (pk?.startsWith(EVENT_PREFIX) && (!sk || sk === LATEST)) return pk.slice(EVENT_PREFIX.length) || null;
  return eventIdFromSk(row.sk);
}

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
  const kind = (r: Item) => str(r[F.reportType]) ?? str(r[F.reportMeaning]);
  const vals = new Set(reports.filter((r) => r && typeof r === "object" && kind(r as Item) === type)
    .map((r) => str((r as Item)[F.reportedAt])).filter((x): x is string => !!x && !Number.isNaN(Date.parse(x))));
  return vals.size === 1 ? [...vals][0] : null;
}

/** 위치 행 → 위치. 지도 점 상태가 아니거나, 운항 ID(operationId)와 위치 행 operation_id 가 다르거나, 좌표가 이상하면 null.
 *  ESTIMATED_POSITION 은 opts.estimate 가 켜져 있고 필수값이 다 있고 숨기는 시각 전(nowMs < hideAtMs)일 때만 */
export function toPosition(raw: Item | undefined, operationId: string | null, opts: PositionOpts = {}): LivePosition | null {
  const item = flat(raw);
  const status = str(item?.[F.posStatus]);
  if (!item || !status) return null;
  if (!operationId || str(item[F.posOperationId]) !== operationId) return null;
  const lat = numv(item[F.lat]), lon = numv(item[F.lon]);
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const exp = numv(item.expiresAtMs);
  const base = { lat, lon, icao24: str(item[F.icao24])?.toLowerCase() ?? null };
  if (status === "ESTIMATED_POSITION") {
    if (!opts.estimate) return null;
    const basisObservationId = str(item[F.basisObservationId]), basisObservedAt = str(item[F.basisObservedAt]);
    const estimatedAt = str(item[F.estimatedAt]), validUntil = str(item[F.validUntil]);
    if (!basisObservationId || !isoOk(basisObservedAt) || !isoOk(estimatedAt) || !isoOk(validUntil)) return null;
    const hideAtMs = Math.min(exp ?? Infinity, Date.parse(validUntil));
    if (opts.nowMs != null && opts.nowMs >= hideAtMs) return null; // 경계 시각부터 숨김
    const u = numv(item[F.uncertaintyNm]);
    return {
      ...base, observedAt: null, status, current: true, hideAtMs,
      estimate: { basisObservationId, basisObservedAt, estimatedAt, validUntil, motionBasis: str(item[F.motionBasis]), uncertaintyNm: u != null && u >= 0 ? u : null },
    };
  }
  if (!OBSERVED_PIN.includes(status)) return null;
  const observedAt = str(item[F.observedAt]);
  if (!isoOk(observedAt)) return null;
  return { ...base, observedAt, status: status as PinStatus, current: CURRENT.includes(status), hideAtMs: exp, estimate: null };
}

/** 응답을 캐시해도 되는 초: 위치가 숨겨질 시각을 넘기지 않게(최대 maxSec). 0 이면 캐시하지 않는다 */
export function cacheSeconds(flights: { position: LivePosition | null }[], nowMs: number, maxSec: number): number {
  const ends = flights.map((f) => f.position?.hideAtMs).filter((x): x is number => x != null);
  if (!ends.length) return maxSec;
  return Math.max(0, Math.min(maxSec, Math.floor((Math.min(...ends) - nowMs) / 1000)));
}

/** 화면 쪽: 숨길 시각이 지난 위치는 뺀다(열린 지도·늦게 온 응답이 만료 위치를 되살리지 않게) */
export function dropExpired<T extends { position: LivePosition | null }>(flights: T[], nowMs: number): T[] {
  return flights.map((f) => (f.position?.hideAtMs != null && nowMs >= f.position.hideAtMs ? { ...f, position: null } : f));
}

/** 다음으로 위치가 숨겨질 시각(없으면 null) */
export function nextHideAt(flights: { position: LivePosition | null }[]): number | null {
  const ends = flights.map((f) => f.position?.hideAtMs).filter((x): x is number => x != null);
  return ends.length ? Math.min(...ends) : null;
}

/**
 * 운항 상세(EVENT LATEST) 또는 전광판 행 → 카드. 위치 행이 있으면 붙인다.
 * want = 편명으로 찾았을 때 그 편명(flight_labels 에서 고를 때 씀)
 */
export function toLiveFlight(eventId: string, item: Item | undefined, pos?: Item, want?: string | null, opts: PositionOpts = {}): LiveFlight | null {
  if (!item) return null;
  const flightNo = pickLabel(item[F.flightLabels], want);
  if (!flightNo) return null;
  const scheduledAt = str(item[F.scheduledAt]);
  const ps = str(flat(pos)?.[F.posStatus]);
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
    position: toPosition(pos, str(item[F.operationId]), opts),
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
