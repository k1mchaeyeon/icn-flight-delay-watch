// 공항별 주차장 → 도착장(여객청사) 도보 시간: 공식 안내 값이 없어(한국공항공사 공항별 주차안내 페이지, 12/10 확인) 지도 거리로 계산했다.
// 좌표: OpenStreetMap(© OpenStreetMap contributors, ODbL) 주차장·청사(aeroway=terminal) 중심점. 도보 경로: routing.openstreetmap.de 보행 경로(OSRM foot).
// 경로가 직선거리의 2.5배를 넘으면(청사 중심점이 건물 안이라 우회 경로가 잡힘) 직선거리 × 1.3 을 쓴다. 분 = 거리 ÷ 70m(분당 보행), 반올림, 최소 1분.
// 주차장 목록·이름: 한국공항공사 공항별 주차안내(12/10). 김해·제주·청주는 OSM에 이름이 없어 공사 안내 그림과 맞춰 정함(근거·확신도는 문서 README).
// 계산 스크립트·원자료: 04_문서/기준설계/주차장_도보시간_1210/. 공항마다 가까운 순서로 둔다(첫 번째가 기본값). 청사 중심점 기준이라 실제 도착장 출입문과 몇십 m 차이가 날 수 있다.
export type ParkWalk = { lot: string; walkM: number; min: number; method: "route" | "straight×1.3"; osm: string };
export const WALK_SPEED_M_PER_MIN = 70;
export const PARK_WALK: Record<string, { terminal: string; lots: ParkWalk[] }> = {
  GMP: { terminal: "김포국제공항 국내선청사", lots: [{ lot: "국내선 제1주차장", walkM: 230, min: 3, method: "straight×1.3", osm: "way/227085076" }, { lot: "국내선 제2주차장", walkM: 582, min: 8, method: "route", osm: "way/1159647113" }] },
  PUS: { terminal: "김해국제공항 국내선청사", lots: [{ lot: "P1 국내선 주차빌딩", walkM: 231, min: 3, method: "straight×1.3", osm: "way/1444975261" }, { lot: "국내선 옥외주차장", walkM: 298, min: 4, method: "straight×1.3", osm: "way/864946854" }, { lot: "P3 여객(화물)주차장", walkM: 429, min: 6, method: "route", osm: "way/864946853" }, { lot: "P2 국제선 주차빌딩", walkM: 633, min: 9, method: "route", osm: "way/1444975252" }, { lot: "국제선 옥외주차장", walkM: 703, min: 10, method: "route", osm: "way/864946858" }] },
  CJU: { terminal: "제주국제공항", lots: [{ lot: "P1 주차장", walkM: 207, min: 3, method: "straight×1.3", osm: "way/289859064" }, { lot: "주차빌딩", walkM: 221, min: 3, method: "straight×1.3", osm: "way/643063764" }, { lot: "P2 장기주차장", walkM: 653, min: 9, method: "route", osm: "way/849753240" }] },
  TAE: { terminal: "대구국제공항", lots: [{ lot: "여객주차장", walkM: 196, min: 3, method: "route", osm: "way/469073171" }] },
  USN: { terminal: "울산공항", lots: [{ lot: "여객주차장", walkM: 91, min: 1, method: "route", osm: "way/186906623" }] },
  CJJ: { terminal: "청주국제공항", lots: [{ lot: "제3주차장", walkM: 215, min: 3, method: "route", osm: "way/860971145" }, { lot: "제1주차장", walkM: 244, min: 3, method: "straight×1.3", osm: "way/125836387" }, { lot: "제2주차장", walkM: 299, min: 4, method: "straight×1.3", osm: "way/658348071" }, { lot: "주차빌딩", walkM: 318, min: 5, method: "route", osm: "way/658348070" }, { lot: "제4주차장", walkM: 627, min: 9, method: "route", osm: "way/864563361" }, { lot: "임시주차장", walkM: 744, min: 11, method: "route", osm: "way/864563362" }] },
  YNY: { terminal: "양양국제공항", lots: [{ lot: "여객주차장", walkM: 142, min: 2, method: "straight×1.3", osm: "way/840875176" }] },
  MWX: { terminal: "무안국제공항", lots: [{ lot: "여객주차장", walkM: 146, min: 2, method: "straight×1.3", osm: "way/845677098" }] },
  KWJ: { terminal: "광주공항", lots: [{ lot: "여객주차장", walkM: 112, min: 2, method: "route", osm: "way/968447490" }] },
  RSU: { terminal: "여수공항", lots: [{ lot: "여객주차장", walkM: 96, min: 1, method: "straight×1.3", osm: "way/319089627" }] },
  HIN: { terminal: "사천공항", lots: [{ lot: "여객주차장", walkM: 146, min: 2, method: "straight×1.3", osm: "way/626724218" }] },
  KPO: { terminal: "포항경주공항", lots: [{ lot: "여객주차장", walkM: 182, min: 3, method: "route", osm: "way/974310457" }] },
  KUV: { terminal: "군산공항", lots: [{ lot: "여객주차장", walkM: 109, min: 2, method: "straight×1.3", osm: "way/975577154" }] },
  WJU: { terminal: "원주공항", lots: [{ lot: "여객주차장", walkM: 26, min: 1, method: "route", osm: "way/359264869" }] },
  ICN: { terminal: "인천국제공항 제1여객터미널", lots: [{ lot: "동측주차타워", walkM: 766, min: 11, method: "route", osm: "way/1378328403" }, { lot: "서측주차타워", walkM: 1205, min: 17, method: "route", osm: "way/1378328404" }] },
};
