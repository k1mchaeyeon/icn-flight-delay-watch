// 처음 열었을 때의 비행일. 주소에 있는 날 → 오늘(KST). 오늘 편이 아직 안 올라온 새벽(03시 배치 전)에도 오늘을 고르고 화면이 준비 중이라고 알린다.
// 빌드에 넣은 저장본(static)에는 오늘이 없으니 저장본의 마지막 날을 쓴다
export function firstDay(days: string[], src: "api" | "static", want: string | null, today: string): string {
  if (want && days.includes(want)) return want;
  return src === "api" || days.includes(today) ? today : days[days.length - 1];
}
