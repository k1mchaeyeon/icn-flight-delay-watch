// 승객에게 보여 줄 말과 계산 도우미 (HTML 1차안 site/index.html과 같은 규칙)
export const tenOf = (late: number, base: number) => (base ? Math.round((10 * late) / base) : 0);
export const late10 = (n: number) => (n <= 0 ? "거의 안 늦어요" : `10번 중 ${n}번 늦어요`);
export const hourName = (h: number) => (h < 12 ? `오전 ${h}시` : h === 12 ? "낮 12시" : `오후 ${h - 12}시`);
export const dur = (m: number) => {
  const r = Math.round(m);
  return r < 60 ? `${r}분` : `${Math.floor(r / 60)}시간${r % 60 ? ` ${r % 60}분` : ""}`;
};
export const hm = (s: string | null | undefined) => (s ? s.slice(11, 16) : "");
export const mins = (s: string | null | undefined) => (s ? +s.slice(11, 13) * 60 + +s.slice(14, 16) : null);
// 자정 넘김·음수도 0~23시로 돌린다(12/10: 도착 예정이 없을 때 '-1:-23'이 나옴)
export const clock = (m: number) => { const t = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
export type DelayTone = "ok" | "warn" | "bad";
export const delayTone = (m: number | null | undefined): DelayTone | undefined => (m == null ? undefined : m <= 15 ? "ok" : m <= 45 ? "warn" : "bad");
export const delayWord = (m: number | null | undefined) => (m == null ? "기록 없음" : m <= 15 ? "제때" : `${dur(m)} 늦음`);
export const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
export const ymd = (s: string) => s.replace(/-/g, "");
export const dayLabel = (d: string) => `${+d.slice(4, 6)}/${+d.slice(6)}(${"일월화수목금토"[new Date(iso(d) + "T00:00:00").getDay()]})`;
export const shift = (d: string, n: number) => {
  const t = new Date(iso(d) + "T00:00:00");
  t.setDate(t.getDate() + n);
  return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}`;
};

// 지연 사유 그룹 → 화면 문구. 옛 분류(cause_map 87→11)와 v2 분류(지연코드 196종) 이름을 둘 다 둔다.
// 회항은 실제 사유라 다른 사유와 같이 순위에 넣는다.
export const CAUSE: Record<string, string> = {
  회항: "회항해서",
  "항공기 연결": "직전 운항이 늦게 와서", 항공교통흐름: "하늘길이 붐벼서", "공항·출입국 절차": "공항 수속이 밀려서", 기상: "날씨 때문에",
  "항공기 정비": "비행기 점검 때문에", "여객·화물처리": "승객·짐 처리가 늦어서", "운항·승무원": "승무원 사정으로", 지상조업: "지상 작업이 늦어서", 기타: "그 밖의 이유로",
  // v2 이름
  "항공기·승객·화물·승무원 연결": "직전 운항·연결이 늦어서", "항공교통흐름(ATFM)": "하늘길이 붐벼서",
  "여객·화물 처리": "승객·짐 처리가 늦어서", "운항 기준·승무원": "승무원 사정으로",
};
// 사유를 확정할 수 없는 그룹(v2 미분류·코드 원문 충돌, 옛 숫자 코드만 남은 편): 분모에는 넣고 맨 아래 한 줄로만 보인다
export const UNKNOWN_CAUSE = new Set(["미분류", "미확정(숫자 코드)"]);
export const AIR_CODE: Record<string, string> = {
  대한항공: "KE", 아시아나항공: "OZ", 제주항공: "7C", 진에어: "LJ", 트리니티항공: "TW", 에어부산: "BX", 에어서울: "RS",
  이스타항공: "ZE", 에어로케이항공: "RF", 파라타항공: "WE", 하이에어: "4H", 섬에어: "XU",
};

/** 기록이 아니라 ADS-B·추정으로 채운 도착 시각이면 " (추정)" */
export const estTag = (src: string | null | undefined) => (src === "adsb" || src === "estimated" ? " (추정)" : "");
