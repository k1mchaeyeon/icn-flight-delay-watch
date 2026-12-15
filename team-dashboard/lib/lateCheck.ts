// '혹시 늦으셨나요?' 계산: 위치는 사용자가 고른다(GPS 안 씀).
// 출발장 입장 마감 = 출발 예정 20분 전: 대한항공(탑승 출발 10분 전 마감)·아시아나(출발 20분 전까지 출발장 입장)·제주항공(탑승 20~10분 전) 국내선 안내 기준(12/10 확인).
// 주차장 → 청사 걸음 = lib/parkingWalk.ts 지도 거리 추정. 청사 안 → 게이트 시간은 근거 자료가 없어 넣지 않는다.
export const GATE_CLOSE_MIN = 20;
export const BOARD_CLOSE_MIN = 10;

export type Place = { name: string; walkMin: number };
export type LateCheck = { gateClose: number; boardClose: number; leaveBy: number; left: number | null; tight: boolean };

/** depSched·now = 그날 0시부터 분. now 가 null 이면(다른 날 편) 남은 시간 없이 시각만 */
export function lateCheck(depSched: number, place: Place, now: number | null): LateCheck {
  const gateClose = depSched - GATE_CLOSE_MIN, boardClose = depSched - BOARD_CLOSE_MIN;
  const leaveBy = gateClose - place.walkMin;
  const left = now == null ? null : leaveBy - now;
  return { gateClose, boardClose, leaveBy, left, tight: left != null && left < 10 };
}
