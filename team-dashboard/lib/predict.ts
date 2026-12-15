// 예약 미리 보기 예측 API 형식(ML 담당이 모델을 붙일 자리). 명세: 04_문서/기준설계/예약_미리보기_predict_API.md
export type PredictRequest = {
  /** 출발·도착 공항 IATA 코드(GMP, CJU …) */
  dep: string; arr: string;
  /** 타는 날(KST) YYYY-MM-DD */
  date: string;
  /** 예정 출발 시각의 시(0~23, KST) */
  hour: number;
  /** 예정 출발 시각의 분(0~59). 편 시각표를 알 때만(12/11 건호님). 없으면 모델은 정각으로 계산 */
  minute?: number;
  /** 항공사 한글 이름(대한항공 …), 편명(KE1157). 없으면 노선·시간대만으로 예측 */
  airline?: string; flight_no?: string;
};
export type PredictResponse = {
  /** 15분 넘게 늦게 출발할 확률(0~1). 회귀 응답에서는 없을 수 있다 */
  prob_late15: number | null;
  /** 예상 출발 지연(분). 예전 분류 응답의 값. 모델이 안 주면 null */
  expected_delay_min?: number | null;
  /** 회귀 응답(12/10 합의): 예상 출발 지연(분)과 범위 위쪽(실제 80%가 이 안) */
  predicted_delay_min?: number;
  p80_min?: number | null;
  /** 화면에 그대로 보여 줄 짧은 이유(예: "금요일 오후", "제주 강풍 예보"). 없으면 빈 배열 */
  reasons: string[];
  model: string; version: string;
};

const IATA = /^[A-Z]{3}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, FNO = /^[A-Z0-9]{2}\d{1,4}$/;
/** 요청 검사: 틀리면 이유 문자열, 맞으면 null */
export function checkPredict(b: unknown): string | null {
  if (!b || typeof b !== "object") return "body must be a JSON object";
  const r = b as Record<string, unknown>;
  if (typeof r.dep !== "string" || !IATA.test(r.dep)) return "dep must be an IATA code";
  if (typeof r.arr !== "string" || !IATA.test(r.arr)) return "arr must be an IATA code";
  if (r.dep === r.arr) return "dep and arr must differ";
  if (typeof r.date !== "string" || !DATE.test(r.date) || Number.isNaN(Date.parse(r.date))) return "date must be YYYY-MM-DD";
  if (!Number.isInteger(r.hour) || (r.hour as number) < 0 || (r.hour as number) > 23) return "hour must be 0-23";
  if (r.minute != null && (!Number.isInteger(r.minute) || (r.minute as number) < 0 || (r.minute as number) > 59)) return "minute must be 0-59";
  if (r.airline != null && (typeof r.airline !== "string" || r.airline.length > 20)) return "airline must be a short string";
  if (r.flight_no != null && (typeof r.flight_no !== "string" || !FNO.test(r.flight_no))) return "flight_no must look like KE1157";
  return null;
}

const numOrNull = (v: unknown) => v == null || (typeof v === "number" && Number.isFinite(v));
/** 모델 응답 검사: 화면이 믿고 쓸 수 있는 모양인지. 회귀 응답(predicted_delay_min)이나 예전 분류 응답(prob_late15 + expected_delay_min) 둘 다 받는다 */
export function isPredictResponse(x: unknown): x is PredictResponse {
  const r = x as Record<string, unknown>;
  if (!r || !Array.isArray(r.reasons) || !r.reasons.every((s) => typeof s === "string") || typeof r.model !== "string" || typeof r.version !== "string") return false;
  const probOk = typeof r.prob_late15 === "number" && r.prob_late15 >= 0 && r.prob_late15 <= 1;
  if (typeof r.predicted_delay_min === "number" && Number.isFinite(r.predicted_delay_min))
    return (r.prob_late15 == null || probOk) && numOrNull(r.p80_min) && numOrNull(r.expected_delay_min);
  return probOk && r.expected_delay_min !== undefined && numOrNull(r.expected_delay_min);
}

export type PredictBand = { label: string; tone: "ok" | "warn" | "bad" };
/** 화면 구간: p80_min(없으면 predicted_delay_min) 기준 10/15/30분 */
export function predictBand(r: Pick<PredictResponse, "predicted_delay_min" | "p80_min">): PredictBand | null {
  const m = r.p80_min ?? r.predicted_delay_min;
  if (m == null) return null;
  if (m <= 10) return { label: "정시 가능성 높음", tone: "ok" };
  if (m <= 15) return { label: "소폭 지연(15분 이내)", tone: "warn" };
  if (m <= 30) return { label: "15~30분 지연 가능", tone: "warn" };
  return { label: "30분 이상 주의", tone: "bad" };
}

/** 카드 두 줄(12/11 건호님 요청): 예정 시각(분까지)을 알면 "18:35 예정 → 보통 18:40쯤 출발" / "10번 중 8번은 18:45 전에 출발했어요",
 *  모르면 "보통 5분쯤 늦게 떠요" / "10번 중 8번은 10분 안에 출발했어요". 0분은 '제시간', 자정을 넘기면 "(다음 날)" */
export function predictLines(r: Pick<PredictResponse, "predicted_delay_min" | "p80_min">, sched: { h: number; m: number } | null): { main: string; range: string | null } {
  const d = Math.max(0, Math.round(r.predicted_delay_min ?? 0));
  const p = r.p80_min == null ? null : Math.max(0, Math.round(r.p80_min));
  if (!sched) return {
    main: d === 0 ? "거의 제시간에 떠요" : `보통 ${d}분쯤 늦게 떠요`,
    range: p == null ? null : p === 0 ? "10번 중 8번은 제시간에 출발했어요" : `10번 중 8번은 ${p}분 안에 출발했어요`,
  };
  const t0 = sched.h * 60 + sched.m;
  const at = (m: number) => { const t = t0 + m, hh = Math.floor((t % 1440) / 60), mm = t % 60; return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}${t >= 1440 ? "(다음 날)" : ""}`; };
  return {
    main: d === 0 ? `${at(0)} 예정 → 거의 제시간에 출발` : `${at(0)} 예정 → 보통 ${at(d)}쯤 출발`,
    range: p == null ? null : p === 0 ? "10번 중 8번은 제시간에 출발했어요" : `10번 중 8번은 ${at(p)} 전에 출발했어요`,
  };
}
