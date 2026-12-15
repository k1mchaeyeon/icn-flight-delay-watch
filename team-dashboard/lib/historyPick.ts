// 과거 통계 여러 벌(빌드에 넣은 history.json, RDS 두 곳) 중 화면에 쓸 것을 고른다(테스트: lib/historyPick.test.mts).
// - 나머지 통계: 기간 끝(period.to)이 가장 최근인 RDS 응답. 같으면 뒤쪽(매일 갱신되는 Airflow 스냅샷, 노선 기준이 바뀌면 이쪽만 따라감). RDS가 없으면 빌드 파일
// - 마중 카드(route_arr_delay): 최근 12개월 기간(arr_delay_period)이 붙은 것 중 끝이 가장 최근인 것.
//   예전 스냅샷은 이 칸이 없어 2023.1~ 전체로 계산돼 있어서, 기간 끝만 같으면 옛 값(김포→제주 P90 32분)이 이기던 문제(12/8 사라님)
import type { History } from "./types";

export function pickHistory(base: History, fetched: History[]): History {
  const latest = fetched.reduce<History | null>((a, b) => (!a || b.period.to >= a.period.to ? b : a), null) ?? base;
  // 편명 목록(flight_list)이 생기기 전 스냅샷이면 빌드 파일 것을 쓴다
  const main = latest.flight_list || !base.flight_list ? latest : { ...latest, flight_list: base.flight_list };
  // 같은 끝이면 RDS(뒤쪽)를 쓴다. RDS는 매일 갱신, 빌드 파일은 배포할 때만 바뀐다
  const arr = [base, ...fetched]
    .filter((h) => h.arr_delay_period)
    .reduce<History | null>((a, b) => (!a || b.arr_delay_period!.to >= a.arr_delay_period!.to ? b : a), null);
  if (!arr || arr === main) return main;
  if (main.arr_delay_period && main.arr_delay_period.to >= arr.arr_delay_period!.to) return main;
  return { ...main, route_arr_delay: arr.route_arr_delay, arr_delay_period: arr.arr_delay_period };
}
