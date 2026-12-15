"use client";

// 출발 전 · 공항에서 · 도착: 같은 "내 비행기"(편명+비행일)를 보고 각 단계 질문에 답한다 (HTML 1차안과 같은 계산·문구)
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Airports, History, Leg, Questions, Satellite, WxTurn } from "@/lib/types";
import { clock, dayLabel, delayTone, dur, estTag, hm, mins, shift } from "@/lib/words";
import { Band, Card, DetailTabs, Headline, HeroCard, Specs, Src, Tiers } from "@/components/ui";
import { LegMap, type LiveView } from "@/components/LegMap";
import { dropExpired, kstHm, nextHideAt, todayKst, type LiveFlight } from "@/lib/live";
import { CascadeGraph } from "@/components/CascadeGraph";
import { BoardingPass } from "@/components/BoardingPass";
import { FidsBoard } from "@/components/FidsBoard";
import { DepartureBoard } from "@/components/DepartureBoard";
import { NotifyButton } from "@/components/NotifyButton";
import { WxNotice } from "@/components/WxWarning";
import { cascadeOrigin, computeCascade } from "@/lib/cascade";
import { TURN, turnBucket } from "@/lib/questions";
import { PARK_WALK } from "@/lib/parkingWalk";
import { applyLive, posState, type PosState } from "@/lib/liveTimes";
import { arrEstimate } from "@/lib/arrEstimate";
import { SNAP } from "@/lib/snap";
import { BOARD_CLOSE_MIN, GATE_CLOSE_MIN, lateCheck } from "@/lib/lateCheck";

type Ctx = { h: History; AP: Airports; ROT: Record<string, Leg[]>; DAYS: string[]; day: string; cur: Leg; goDay: (d: string, fno?: string) => void; SAT: Satellite | null; Q?: Questions | null };
const koOf = (AP: Airports) => (c: string | null) => (c ? AP[c]?.ko ?? c : "");
const KACS = (days: string[]) => `한국공항공사 API · ${days.length > 1 ? `${dayLabel(days[0])}~${dayLabel(days[days.length - 1])}` : dayLabel(days[0])} · 15분 초과 지연`;
/** 오늘 편이면 실시간 운항 API(/api/live/flight)를 15초마다 읽는다. 꺼져 있거나(404) 실패하면 null → 과거 운항 재생 그대로.
 *  rev25: 늦게 도착한 옛 응답은 버리고(요청 순번), 위치가 숨겨질 시각(hideAtMs)이 되면 다음 응답을 기다리지 않고 핀을 뺀다 */
function useLiveFlight(flightNo: string, day: string): LiveFlight[] {
  const [f, setF] = useState<LiveFlight[]>([]);
  useEffect(() => {
    setF([]);
    // 개인 사이트 사본은 실시간 위치를 쓰지 않는다(팀 서버 API 없음)
    if (SNAP || !flightNo || day !== todayKst()) return;
    let stop = false, sent = 0, shown = 0;
    const load = () => {
      const id = ++sent;
      fetch(`/api/live/flight?no=${encodeURIComponent(flightNo)}&date=${day}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((x: { flights?: LiveFlight[] }) => { if (!stop && id > shown) { shown = id; setF(dropExpired(x.flights ?? [], Date.now())); } })
        .catch((e: Error) => { if (!stop && id > shown) { shown = id; setF([]); if (e.message !== "404") console.info("실시간 운항을 못 받음:", e.message); } });
    };
    load();
    const t = setInterval(load, 15000);
    return () => { stop = true; clearInterval(t); };
  }, [flightNo, day]);
  // 열린 화면: 다음 숨김 시각에 맞춰 만료된 위치를 뺀다
  useEffect(() => {
    const at = nextHideAt(f);
    if (at == null) return;
    const t = setTimeout(() => setF((cur) => dropExpired(cur, Date.now())), Math.max(0, at - Date.now()));
    return () => clearTimeout(t);
  }, [f]);
  return f;
}

// 전광판 상태 글자(영문)
const boardStatus = (d: number | null | undefined) => (d == null ? "SCHEDULED" : d > 15 ? `DELAYED +${Math.round(d)}` : "ON TIME");
// 카드 상태는 한국어 한 가지로: 공항에서 탭 = 출발 공항 기준, 도착 탭 = 도착 공항 기준(12/10: 탭마다 영어 상태가 달라 헷갈림)
const depState = (r: Leg) => {
  const d = r.dep_delay_gate_est_min;
  if (r.dep_status && /결항|취소/.test(r.dep_status)) return { t: "결항", tone: "bad" as const };
  if (r.dep_actual_at) return d != null && d > 15 ? { t: `지연 출발함 (${Math.round(d)}분)`, tone: delayTone(d) ?? "warn" } : { t: "출발함", tone: "ok" as const };
  return d != null && d > 15 ? { t: `지연 (${Math.round(d)}분 늦을 듯)`, tone: delayTone(d) ?? "warn" } : { t: "출발 예정", tone: "ok" as const };
};
const arrState = (r: Leg) => (r.arr_actual_at ? "착륙함" : "도착 예정");
const legsOf = (rows: Leg[], r: Leg) => rows.filter((x) => x.reg_no === r.reg_no).sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1));

export function LeaveTab({ h, AP, ROT, DAYS, day, cur, goDay, SAT, Q }: Ctx) {
  const ko = koOf(AP);
  const r = cur, d = r.dep_delay_gate_est_min;
  const legs = legsOf(ROT[day], r), i = legs.indexOf(r), prev = i > 0 ? legs[i - 1] : null;
  const flights = useLiveFlight(r.flight_no, day);
  const live = flights.find((f) => f.position) ?? flights.find((f) => f.direction === "DEP" && f.airport === r.dep_airport) ?? flights[0] ?? null;
  // 내 편 출발 전이면 지금 이 기체는 앞 편을 운항 중 → 앞 편 편명으로 위치를 찾는다(같은 구간·같은 기체일 때만)
  const mineGone = !!r.dep_actual_at || flights.some((f) => f.completedAt && f.direction === "DEP");
  const prevFlights = useLiveFlight(!mineGone && prev ? prev.flight_no : "", day);
  const prevLive = prev ? prevFlights.find((f) => f.position && f.origin === prev.dep_airport && f.destination === prev.arr_airport && (!f.regNo || !r.reg_no || f.regNo === r.reg_no)) ?? null : null;
  // 실시간 위치(ADS-B 관측)가 있으면 그 좌표에 핀. 없으면(이륙 전·도착 뒤·관측 끊김) 시각표로 그린 위치를 흐리게 보여 주고 '실시간 위치 없음'으로 구분한다.
  // 지도 시각은 실시간 운항의 출발 완료·도착 예정·도착 완료로 덮는다(아침 스냅샷 값이 틀릴 때가 있음, lib/liveTimes.ts)
  const liveView: LiveView | null = live?.position ? { position: live.position } : prevLive?.position ? { position: prevLive.position, via: prev!.flight_no } : null;
  const mapCur = useMemo(() => applyLive(r, flights), [r, flights]);
  const mapLegs = useMemo(() => legs.map((x) => (x === r ? mapCur : x)), [legs, r, mapCur]);
  const why = posState(mapCur, !!liveView, day === todayKst());
  const chain = useMemo(() => computeCascade(mapLegs), [mapLegs]);
  // 경보 카드(TurnWx)와 같은 조건: 준비 시간 40분 이하 구간 + 출발 공항 경보 중이면 답 카드도 '확인'을 말한다
  const tb = r.sched_turnaround_min, wxNow = (r.dep_wx_warning ?? "").trim();
  const tightWx = !!r.prev_flight && tb != null && tb >= 15 && tb <= 240 && turnBucket(tb) === TURN[0] && !!wxNow;
  const carried = (r.carried_delay_min ?? 0) > 0 && ["propagated", "external"].includes(r.delay_origin_type);
  const on = (dd: string) => ROT[dd]?.find((x) => x.flight_no === r.flight_no && x.dep_airport === r.dep_airport);
  // 같은 편명은 매일 같은 번호로 뜬다 → 오늘·어제·지난주 같은 요일 지연을 막대 하나씩으로 나란히(요일마다 경향이 달라서)
  const cmpRows = [["오늘", day], ["어제", shift(day, -1)], ["지난주 같은 요일", shift(day, -7)]].map(([label, dd]) => {
    const x = dd === day ? r : on(dd), m = x?.dep_delay_gate_est_min;
    return { label, dd, m: m == null ? null : Math.max(0, Math.round(m)), loading: !ROT[dd] && DAYS.includes(dd) };
  });
  return (
    <div className="flex flex-col gap-4">
      {/* 맨 위 = 왼쪽 출발 전광판(내 편 줄이 켜지고 결론이 펼쳐짐) · 오른쪽 내 비행기 지도. 좁은 화면에선 위아래 */}
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <DepartureBoard className="xl:flex-1" legs={mapLegs} r={mapCur} ko={ko} day={day}
            action={d == null || r.dep_actual_at ? undefined : d <= 15 ? (tightWx ? "경보 중 · 출발 시각 다시 확인" : "예정대로 공항에 가세요") : d <= 45 ? "탑승 시각은 항공사 안내로 한 번 더 확인하세요" : "많이 늦어요. 공항 탭에서 다른 비행기도 보세요"} />
          <WxNotice leg={r} ko={ko} />
          {!SNAP && day >= todayKst() && !mapCur.arr_actual_at && <NotifyButton flightNo={r.flight_no} date={day} />}
        </div>
        {/* 지도 = 내 편을 탈 기체가 지금 어디쯤인지(앞 편을 마치고 오는 중이면 늦을지 미리 안다) */}
        <Card title="내 비행기는 지금 어디?" className="flex flex-col" bodyClass="flex flex-1 flex-col pt-1">
          <p className="mb-3 text-small text-ink-2">{mapNote(mapCur, prev, day === todayKst(), ko)}</p>
          <LegMap fill key={r.flight_no + day} legs={mapLegs} chain={chain} cur={mapCur} AP={AP} live={liveView} why={why} pass={(close) => <BoardingPass r={mapCur} ko={ko} compact onClose={close} />} />
          {live && <LiveLine f={flights.find((x) => x.direction === "ARR" && x.completedAt) ?? live} why={why} />}
          <Src>{KACS([day])}</Src>
        </Card>
      </div>

      {/* 아래(접어 둠) = 왜 그런지(준비 시간 × 경보) · 평소(어제·지난주) */}
      <DetailTabs items={[
        ...(Q?.wx_turn && turnWxOk(r, Q.wx_turn) ? [{ id: "leave-turn", label: "준비 시간·날씨", body: <TurnWx r={r} q={Q.wx_turn} ko={ko} /> }] : []),
        { id: "leave-days", label: "오늘·어제·지난주", body: (
          <Card title={`${r.flight_no} 오늘 · 어제 · 지난주`}>
            <DayBars rows={cmpRows} />
            <Src>{KACS(DAYS)}</Src>
          </Card>
        ) },
      ]} />
    </div>
  );
}

// 다음 출발 준비 시간 × 출발 공항 날씨 특보: 설명 문단 없이 '직전 비행 도착 → 이 편 출발' 띠 하나와 특보 있을 때·없을 때 지연 막대 두 줄(12/10 피드백: 말이 어렵다)
// 숫자는 /api/questions 가 RDS 회전 스냅샷(경보 수집 시작 뒤 모든 날)으로 매일 다시 계산. 한 칸이 30편 미만이면 카드를 안 보인다
const turnWxOk = (r: Leg, q: WxTurn) => {
  const t = r.sched_turnaround_min;
  if (!r.prev_flight || t == null || t < 15 || t > 240) return false;
  const b = turnBucket(t), n = (w: boolean) => q.cells.find((c) => c.buf === b && c.warn === w)?.n ?? 0;
  return n(false) >= 30 && n(true) >= 30;
};
function TurnWx({ r, q, ko }: { r: Leg; q: WxTurn; ko: (c: string | null) => string }) {
  const t = r.sched_turnaround_min;
  if (!r.prev_flight || t == null || t < 15 || t > 240) return null;
  const b = turnBucket(t), now = (r.dep_wx_warning ?? "").trim();
  const cell = (w: boolean) => q.cells.find((c) => c.buf === b && c.warn === w);
  const calm = cell(false), wx = cell(true);
  if (!calm || !wx || calm.n < 30 || wx.n < 30) return null;
  const pc = (a: number, n: number) => Math.round((100 * a) / n);
  const short = b === TURN[0];
  const arr = mins(r.prev_arr_sched_at ?? null), dep = mins(r.dep_sched_at);
  const tone = short ? "bad" : b === TURN[1] ? "warn" : "ok";
  const col = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" }[tone];
  const fill = Math.min(100, (100 * t) / 90);
  const ap = ko(r.dep_airport);
  return (
    <Card title="다음 출발까지 준비 시간">
      <div className="flex items-baseline gap-2">
        <span className={`sf num text-head leading-none ${tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-bad"}`}>{t}분</span>
        <span className="text-body font-medium text-ink">{short ? "짧아요 · 앞 편이 늦으면 같이 늦기 쉬워요" : "40분 넘게 남아 여유 있어요"}</span>
      </div>
      <div className="mt-4" aria-hidden="true">
        <div className="relative h-3 rounded-full bg-chart">
          <div className={`absolute inset-y-0 left-0 rounded-full ${col}`} style={{ width: `${fill}%` }} />
          <div className="absolute inset-y-[-4px] w-[2px] bg-ink" style={{ left: `${(100 * 40) / 90}%` }} />
        </div>
        <div className="num mt-1.5 flex justify-between text-small text-ink-3">
          <span>{r.prev_flight} 도착{arr != null ? ` ${clock(arr)}` : ""}</span>
          <span>40분</span>
          <span>{r.flight_no} 출발{dep != null ? ` ${clock(dep)}` : ""}</span>
        </div>
      </div>
      <p className="mt-5 flex items-center gap-2 text-body font-medium text-ink">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={now ? "text-warn" : "text-ink-3"}><path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9a3.5 3.5 0 0 1 .5 6.97" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />{now && <path d="m12 13-2 4h3l-2 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}</svg>
        {now ? `${ap} 날씨 특보 중 (${now.split(",").join("·")})` : `${ap} 날씨 특보 없음`}
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {([["특보 없을 때", calm, !now], ["특보 있을 때", wx, !!now]] as const).map(([label, c, mine]) => (
          <div key={label} className="grid grid-cols-[96px_minmax(0,1fr)_56px] items-center gap-3 text-small">
            <span className={mine ? "font-semibold text-ink" : "text-ink-2"}>{label}</span>
            <span className="h-3 rounded-full bg-chart"><span className={`block h-3 rounded-full ${mine ? (label === "특보 있을 때" ? "bg-warn" : "bg-ink-2") : "bg-ink-3/40"}`} style={{ width: `${pc(c.late, c.n)}%` }} /></span>
            <span className="num text-right text-ink">{pc(c.late, c.n)}% 늦음</span>
          </div>
        ))}
      </div>
      <Src>준비 시간 {b} 편 · 한국공항공사 API 운항 기록 {dayLabel(q.period.from)}~{dayLabel(q.period.to)} · 특보 = 기상청 공항경보 · 15분 초과 지연</Src>
    </Card>
  );
}

// 오늘·어제·지난주 같은 요일 이 편 지연: 가로 막대(15분 넘으면 주황, 45분 넘으면 빨강), 15분 선 표시
function DayBars({ rows }: { rows: { label: string; dd: string; m: number | null; loading: boolean }[] }) {
  const max = Math.max(60, ...rows.map((x) => x.m ?? 0));
  const col = (m: number) => (m <= 15 ? "bg-ok" : m <= 45 ? "bg-warn" : "bg-bad");
  // 15분 기준선은 세 막대를 관통하는 한 줄 + 바로 아래 작은 라벨(12/10: 줄마다 따로 그은 선이 헷갈림). 막대 열 = 전체 − 이름 120px − 값 72px − 간격 24px
  const x15 = `calc(132px + (100% - 216px) * ${15 / max})`;
  return (
    <div className="relative pb-6">
      <div className="grid grid-cols-[120px_minmax(0,1fr)_72px] items-center gap-x-3 gap-y-3">
        {rows.map((x) => (
          <Fragment key={x.label}>
            <span className="text-small text-ink-2">{x.label}<span className="num block text-small text-ink-3">{dayLabel(x.dd)}</span></span>
            <span className="relative h-4 rounded-full bg-chart">
              {x.m != null && <span className={`absolute inset-y-0 left-0 rounded-full ${col(x.m)}`} style={{ width: `${Math.max(2, (100 * x.m) / max)}%` }} />}
            </span>
            <span className="num text-right text-body font-medium text-ink">{x.m != null ? (x.m <= 15 ? "제때" : `${x.m}분`) : x.loading ? "…" : x.label === "오늘" ? "출발 전" : "기록 없음"}</span>
          </Fragment>
        ))}
      </div>
      <span aria-hidden="true" className="absolute bottom-5 top-0 w-[2px] bg-ink-3" style={{ left: x15 }} />
      <span className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-small text-ink-3" style={{ left: x15 }}>지연 기준 15분</span>
    </div>
  );
}

// 공항에서: 맨 위 카드(왼쪽 큰 예상 출발 시각 · 오른쪽 얼마나·왜 + 제원 줄, 양옆 파랑 사선) → 회색 띠(예상 대기 세 카드) → 흰 띠(같은 노선 다음 비행기 = 공항 출발 안내판)
export function AirportTab({ h, AP, ROT, day, cur }: Ctx) {
  const ko = koOf(AP);
  // 오늘 편은 실시간 운항 값(출발·도착 완료)으로 아침 스냅샷을 덮는다. 직전 운항도 같이(12/10: 7C123 '15:50 도착 예정' → 실제 14:41 착륙)
  const meLive = useLiveFlight(cur.flight_no, day), prevLive = useLiveFlight(cur.prev_flight ?? "", day);
  const r = useMemo(() => applyLive(cur, meLive), [cur, meLive]), d = r.dep_delay_gate_est_min, t = r.delay_origin_type, pd = r.prev_arr_delay_min ?? 0;
  const late = d != null && d > 15;
  const carried = ["propagated", "external"].includes(t) && (r.carried_delay_min ?? 0) > 0;
  const a = late ? `${Math.round(d!)}분 늦게 떠요` : "늦지 않았어요";
  let b = "예정대로 준비하세요", lead: React.ReactNode = null;
  if (late && carried) {
    // 앞 편이 제때(5분 이하) 왔는데 넘어온 지연이 있으면 준비 시간이 짧은 탓
    b = pd > 5 ? `직전 운항이 ${dur(pd)} 늦게 와서` : "직전 운항 뒤 준비 시간이 짧아서";
    const o = cascadeOrigin(computeCascade(legsOf(ROT[day], r)), r.flight_no);
    lead = <>{r.prev_flight}편 {hm(r.prev_arr_actual_at)} 도착 → 이 편 {hm(r.dep_sched_at)} 출발 예정 · {dur(r.carried_delay_min ?? 0)} 넘어옴{o && o.hops > 1 ? ` · ${o.origin.leg.flight_no}편부터 ${o.hops}편째` : ""}</>;
  } else if (late && t === "first_leg") { b = "오늘 첫 비행이에요"; lead = "직전 운항 탓은 아니에요"; }
  else if (late && t === "unknown") b = "이유는 기록이 없어요";
  else if (late) { b = "이 편에서 늦어졌어요"; lead = "직전 운항은 제때 왔어요"; }

  const hr = h.route_hour.find((x) => x.dep === ko(r.dep_airport) && x.arr === ko(r.arr_airport) && x.h === +r.dep_sched_at.slice(11, 13));
  const p50 = hr ? Math.max(0, Math.round(hr.p50)) : null, p90 = hr ? Math.max(0, Math.round(hr.p90)) : null;
  const t0 = mins(r.dep_sched_at) ?? 0;
  // 같은 노선 다른 편: 내 편 예정 30분 전부터. 내 편도 같이 넣어 앞뒤가 보이게(12/10: 13:40 편에 13:30 편이 '다음 비행기'로 떠서 헷갈림)
  const route = ROT[day].filter((x) => x.dep_airport === r.dep_airport && x.arr_airport === r.arr_airport && (mins(x.dep_sched_at) ?? 0) >= t0 - 30)
    .sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1));
  // r은 다른 배열(검색 결과 등)에서 온 객체일 수 있어 참조 대신 편명·예정 시각으로 찾는다
  const isMine = (x: Leg) => x.flight_no === r.flight_no && x.dep_sched_at === r.dep_sched_at;
  const alts = route.slice(0, Math.max(6, route.findIndex(isMine) + 4)).slice(0, 8);
  const others = alts.filter((x) => !isMine(x)).length;
  const prevRaw = r.prev_flight ? ROT[day].find((x) => x.flight_no === r.prev_flight && x.arr_airport === r.dep_airport) : undefined;
  const prevLeg = prevRaw ? applyLive(prevRaw, prevLive) : undefined;
  const prevArr = prevLeg?.arr_actual_at ?? r.prev_arr_actual_at;
  // 맨 위: 같은 공항에서 내 편 바로 앞에 뜨는 2~3편(목적지 상관없음). 앞 편이 줄줄이 늦으면 활주로·게이트가 밀리는 중이라 내 편도 늦기 쉽다
  const ahead = ROT[day].filter((x) => x.dep_airport === r.dep_airport && x !== r && x.dep_sched_at <= r.dep_sched_at && (mins(x.dep_sched_at) ?? 0) >= t0 - 120)
    .sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1)).slice(-3);

  return (
    <div className="flex flex-col gap-6">
      <Card title={`${ko(r.dep_airport)}에서 내 편 바로 앞 비행기`}>
        {ahead.length ? (
          <ul className="flex flex-col">
            {ahead.map((x) => {
              const st = depState(x);
              return (
                <li key={x.flight_no + x.dep_sched_at} className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-3 last:border-b-0">
                  <span className="num text-body font-semibold text-ink">{hm(x.dep_sched_at)}</span>
                  <span className="min-w-0 truncate text-body text-ink"><b className="num font-semibold">{x.flight_no}</b> <span className="text-ink-2">→ {ko(x.arr_airport)}</span></span>
                  <span className={`text-small font-semibold ${TONE_CLS[st.tone]}`}>{st.t}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-body text-ink-2">내 편 앞 2시간 안에 뜨는 비행기가 없어요</p>}
        <Src>{KACS([day])} · 내 편 예정 출발 {hm(r.dep_sched_at)} 기준</Src>
      </Card>
      <HeroCard tone={delayTone(d)} stat={d == null ? hm(r.dep_sched_at) : clock(t0 + Math.max(0, d))}
        statNote={d == null ? "출발 예정" : `예상 출발 · 예정 ${hm(r.dep_sched_at)}`}>
        <Headline eyebrow={`${r.flight_no} · 지연 원인`} a={a} b={b} lead={lead} />
        <Specs rows={[["구간", `${ko(r.dep_airport)} → ${ko(r.arr_airport)}`], ["직전 운항", r.prev_flight ? `${r.prev_flight} · ${prevLeg ? `${ko(prevLeg.dep_airport)} → ` : ""}${ko(r.dep_airport)} · ${prevArr ? `${hm(prevArr)} 도착함` : (prevLeg?.arr_sched_at ?? r.prev_arr_sched_at) ? `${hm(prevLeg?.arr_sched_at ?? r.prev_arr_sched_at)} 도착 예정` : "도착 기록 없음"}` : "없음(첫 비행)"], ["기체", r.reg_no], ["출발 상태", <span key="s" className={TONE_CLS[depState(r).tone]}>{depState(r).t}</span>]]} />
        {d != null && d > 45 && <a href="#alts" className="btn mt-6 inline-flex h-11 items-center bg-accent px-6 text-accent-ink hover:bg-accent-strong">같은 노선 다른 비행기</a>}
      </HeroCard>
      <RunningLate r={r} day={day} ko={ko} />
      <WxNotice leg={r} ko={ko} />
      <DetailTabs items={[
        { id: "spread", label: "이 시간대 실제 출발 시각", body: (
          <Band eyebrow="지난 기록으로 본 출발" title={p90 != null ? `예정 ${hm(r.dep_sched_at)} → 보통 ${clock(t0 + p90)} 전에 떠요` : "지난 기록 부족"}>
            {p90 != null && p50 != null ? (
              <>
                <p className="-mt-2 mb-6 text-body text-ink-2">{+r.dep_sched_at.slice(11, 13)}시대 비행기 10대 중 9대가 이 시각 전에 떴어요</p>
                <DepartSpread t0={t0} p50={p50} p90={p90} mine={d == null ? null : Math.max(0, Math.round(d))} late={late} />
              </>
            ) : <p className="text-ink-2">이 노선 이 시간대는 기록이 적어요</p>}
            <Src>항공정보포털 · {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}{hr ? ` · ${hr.flights.toLocaleString()}편` : ""}</Src>
          </Band>
        ) },
        { id: "alts", label: `${ko(r.arr_airport)} 가는 다른 비행기`, body: (
          <Band white eyebrow="같은 노선 다른 비행기" title={others ? `내 편 앞뒤 ${others}편` : "다른 비행기 없음"}>
            {others ? (
              <>
                <p className="-mt-2 mb-4 text-body text-ink-2">파란 테두리가 내 비행기예요</p>
                <FidsBoard rows={alts} ko={ko} mine={r} />
              </>
            ) : <p className="text-ink-2">이날 {ko(r.arr_airport)} 가는 다른 비행기는 없어요</p>}
            <Src>{KACS([day])}</Src>
          </Band>
        ) },
      ]} />
    </div>
  );
}

// 지난 기록 출발 분포 한 줄: 예정 시각부터 '절반(진초록)·10대 중 9대(옅은 초록)' 구간, 이 비행기 예상 출발 = 핀
function DepartSpread({ t0, p50, p90, mine, late }: { t0: number; p50: number; p90: number; mine: number | null; late: boolean }) {
  const span = Math.max(p90, mine ?? 0) + 10;
  const at = (m: number) => `${(100 * m) / span}%`;
  return (
    <div className="lift rounded-[16px] bg-surface px-6 pb-6 pt-10">
      <div className="relative h-4 rounded-full bg-chart">
        <span className="absolute inset-y-0 left-0 rounded-full bg-ok/30" style={{ width: at(p90) }} />
        <span className="absolute inset-y-0 left-0 rounded-full bg-ok" style={{ width: at(Math.max(1, p50)) }} />
        {mine != null && (
          <span className="absolute -top-8 flex -translate-x-1/2 flex-col items-center" style={{ left: at(mine) }}>
            <span className={`whitespace-nowrap rounded-[6px] px-2 py-0.5 text-small font-semibold ${late ? "bg-bad text-white" : "bg-accent text-accent-ink"}`}>이 비행기 {clock(t0 + mine)}</span>
            <span className={`h-6 w-[2px] ${late ? "bg-bad" : "bg-accent"}`} />
          </span>
        )}
      </div>
      <div className="num relative mt-2 h-10 text-small text-ink-2">
        <span className="absolute left-0">예정<b className="block text-body text-ink">{clock(t0)}</b></span>
        {(100 * p50) / span >= 16 && (100 * (p90 - p50)) / span >= 16 && <span className="absolute -translate-x-1/2 text-center" style={{ left: at(p50) }}>절반<b className="block text-body text-ink">{clock(t0 + p50)}</b></span>}
        <span className="absolute -translate-x-1/2 text-center" style={{ left: at(p90) }}>10대 중 9대<b className="block text-body text-ink">{clock(t0 + p90)}</b></span>
      </div>
    </div>
  );
}

// 혹시 늦으셨나요?: 지금 있는 곳을 직접 고르면(GPS 안 씀) 출발장 마감까지 여기서 언제 움직여야 하는지 보여 준다
function RunningLate({ r, day, ko }: { r: Leg; day: string; ko: (c: string | null) => string }) {
  const places = [{ name: "청사 안", walkMin: 0 }, ...(PARK_WALK[r.dep_airport]?.lots ?? []).map((l) => ({ name: l.lot, walkMin: l.min }))];
  const [pi, setPi] = useState(0);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => { const t = kstHm(new Date().toISOString()).split(":").map(Number); setNow(t[0] * 60 + t[1]); };
    tick(); const id = setInterval(tick, 30_000); return () => clearInterval(id);
  }, []);
  useEffect(() => { setPi(0); }, [r.dep_airport]);
  if (r.dep_actual_at) return null;
  const place = places[pi] ?? places[0];
  const c = lateCheck(mins(r.dep_sched_at) ?? 0, place, day === todayKst() ? now : null);
  return (
    <Card title="혹시 늦으셨나요?">
      <div role="radiogroup" aria-label="지금 있는 곳" className="flex flex-wrap gap-1.5">
        {places.map((p, i) => (
          <button key={p.name} type="button" role="radio" aria-checked={i === pi} onClick={() => setPi(i)}
            className={`h-9 rounded-full px-3.5 text-small ${i === pi ? "bg-ink text-surface" : "border border-line-strong text-ink-2 hover:border-ink"}`}>{p.name}</button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="text-small text-ink-3">{place.walkMin ? `${place.name}에서 늦어도` : "출발장 입장 마감"}</p>
          <p className={`sf num text-display leading-none ${c.tight ? "text-bad" : "text-ink"}`}>{clock(c.leaveBy)}</p>
        </div>
        {c.left != null && <p className={`pb-1 text-sub font-medium ${c.left < 0 ? "text-bad" : c.tight ? "text-warn" : "text-ink-2"}`}>{c.left < 0 ? `${dur(-c.left)} 지났어요` : c.left === 0 ? "지금 바로 움직이세요" : `${dur(c.left)} 남았어요`}</p>}
      </div>
      <p className="mt-2 text-small text-ink-2">{place.walkMin ? `청사까지 걸어서 약 ${place.walkMin}분 · 출발장 마감 ${clock(c.gateClose)} · ` : ""}탑승 마감 {clock(c.boardClose)}</p>
      {c.tight && (
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-body text-ink">
          <li>항공사 카운터·직원에게 편명({r.flight_no})을 말하고 먼저 안내받으세요</li>
          <li>못 탈 것 같으면 항공사에 다음 편 변경을 문의하세요</li>
          <li><a href="#alts" className="underline underline-offset-4">{ko(r.arr_airport)} 가는 다음 비행기 보기</a></li>
        </ul>
      )}
      <p className="mt-3 text-small text-ink-3">마감 = 출발 예정 {GATE_CLOSE_MIN}분·{BOARD_CLOSE_MIN}분 전(항공사 국내선 안내) · 걸음은 지도 거리 기준 추정이에요</p>
    </Card>
  );
}

const TONE_CLS = { ok: "text-ok", warn: "text-warn", bad: "text-bad" } as const;
const EXIT = 15;
// 도착: 맨 위 카드(왼쪽 큰 도착장 시각 · 오른쪽 예정 대비 + 제원 줄) → 마중/탑승객 알약 탭(고른 것 먹색) → 회색 띠(왼쪽 입력 · 오른쪽 결과 카드) → 세 카드
export function ArriveTab({ h, AP, ROT, day, cur }: Ctx) {
  const ko = koOf(AP);
  const meLive = useLiveFlight(cur.flight_no, day);
  const r = useMemo(() => applyLive(cur, meLive), [cur, meLive]), schedOrNull = arrEstimate(r, ROT[day] ?? []), schedEst = !r.arr_sched_at && schedOrNull != null;
  const sched = schedOrNull ?? 0, land = mins(r.arr_actual_at) ?? sched;
  const schedLabel = `${clock(sched)}${schedEst ? " (추정)" : ""}`;
  const diff = r.arr_actual_at ? land - sched : null;
  const [meet, setMeet] = useState(() => clock(Math.ceil((land + 90) / 30) * 30));
  const [out, setOut] = useState(15), [move, setMove] = useState(40);
  // 마중: 공항까지 이동 시간만 넣는다. 주차장 → 도착장 도보는 공항별 지도 거리 값(lib/parkingWalk.ts). 주차장을 고르면 그 값으로, 기본은 가장 가까운 곳
  const [drive, setDrive] = useState(40);
  const pw = PARK_WALK[r.arr_airport];
  const [lotIdx, setLotIdx] = useState(0);
  useEffect(() => { setLotIdx(0); }, [r.arr_airport]);
  const lot = pw?.lots[lotIdx] ?? pw?.lots[0], walk = lot?.min ?? 0;
  const rd = h.route_arr_delay.find((x) => x.dep === ko(r.dep_airport) && x.arr === ko(r.arr_airport));
  const p50 = rd ? Math.round(rd.p50) : 0, p90 = rd ? Math.round(rd.p90) : 0;
  const ap = h.arr_delay_period ?? h.period;
  const leaveAt = (arrMin: number) => clock(arrMin + 5 + EXIT - drive - walk);
  useEffect(() => { setMeet(clock(Math.ceil((land + 90) / 30) * 30)); }, [land]);
  const [mh, mm] = meet.split(":").map(Number);
  const left = mh * 60 + mm - (land + 5 + out + move);
  // 폭은 칸마다 따로(같은 줄에 w-28·w-36이 같이 붙으면 CSS 순서로 하나만 먹는다). 시각 칸은 "오후 06:00" + 시계 아이콘이 다 들어가게
  const field = "num h-11 w-28 rounded-[4px] border border-line-strong bg-surface px-3 text-sub font-medium text-ink focus:border-ink";
  const timeField = field.replace("w-28", "w-[184px]");
  const lab = "flex flex-col gap-2 text-small font-medium text-ink-2";
  const panel = "lift flex flex-col justify-center rounded-[16px] bg-surface px-6 py-7 text-ink md:px-8";
  // 계산기 두 개가 누구용인지 안 보여서 먼저 고르게 한다(기본 = 마중, 타고 오는 사람은 비행 중이라 덜 씀)
  const [who, setWho] = useState<"pick" | "me">("pick");
  if (schedOrNull == null && !r.arr_actual_at) return (
    <Card title={`${r.flight_no} · ${ko(r.dep_airport)} → ${ko(r.arr_airport)}`}><p className="text-body text-ink-2">도착 예정 시각이 아직 없어요. 출발 전 탭에서 출발 시각을 확인하세요</p></Card>
  );
  return (
    <div className="flex flex-col gap-6">
      <HeroCard stat={clock(land + 5 + EXIT)} statNote="도착장 예상">
        <Headline eyebrow={`${r.flight_no} · ${ko(r.arr_airport)} 도착`}
          a={diff == null ? `${schedLabel} 도착 예정` : diff > 5 ? `예정보다 ${dur(diff)} 늦게` : diff < -5 ? `예정보다 ${dur(-diff)} 일찍` : "예정대로 왔어요"}
          lead={`${r.arr_actual_at ? `${hm(r.arr_actual_at)} 착륙${estTag(r.arr_time_source)}` : `${schedLabel} 도착 예정`} + 내려서 나오기까지 약 ${5 + EXIT}분`} />
        <Specs rows={[["구간", `${ko(r.dep_airport)} → ${ko(r.arr_airport)}`], ["도착 예정", schedOrNull == null ? "—" : schedLabel], ["실제 착륙 시간", r.arr_actual_at ? `${hm(r.arr_actual_at)}${estTag(r.arr_time_source)}` : "—"], ["도착 상태", arrState(r)]]} />
      </HeroCard>
      <div role="radiogroup" aria-label="보는 사람" className="flex gap-2">
        {([["pick", "마중"], ["me", "탑승객"]] as const).map(([k, label]) => (
          <button key={k} role="radio" aria-checked={who === k} onClick={() => setWho(k)}
            className={`h-11 rounded-full px-6 text-body font-medium ${who === k ? "bg-accent text-accent-ink" : "border border-line-strong text-ink hover:border-ink"}`}>{label}</button>
        ))}
      </div>
      {who === "pick" && <Band eyebrow="마중" title="집에서 나설 시각">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-wrap content-start gap-x-6 gap-y-5 py-2">
            <MinInput label="공항까지(분)" value={drive} onChange={setDrive} className={field} labelClass={lab} />
            <div className="w-full text-body text-ink-2">
              {pw ? (
                <>
                  <p className="mb-3 text-sub font-semibold text-ink">주차장 고르기</p>
                  <div role="radiogroup" aria-label="주차장" className="grid grid-cols-2 gap-2">
                    {pw.lots.map((x, i) => (
                      <button key={x.lot} type="button" role="radio" aria-checked={i === lotIdx} onClick={() => setLotIdx(i)}
                        className={`flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-[12px] border-2 px-4 py-3 text-left ${i === lotIdx ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong"}`}>
                        <span className="w-full truncate text-body font-semibold">{x.lot}</span>
                        <span className="num text-small">걸어서 <b className={i === lotIdx ? "text-accent" : "text-ink"}>{x.min}분</b> · {x.walkM}m</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-cap text-ink-3">도착장까지 지도 거리로 잰 추정이에요</p>
                </>
              ) : <p className="text-ink-3">이 공항은 주차장 도보 시간이 없어요. 걷는 시간은 따로 잡아 주세요</p>}
            </div>
          </div>
          <div className={panel}>
            <p className="text-body text-ink-3">{r.arr_actual_at ? `${hm(r.arr_actual_at)} 착륙${estTag(r.arr_time_source)} 기준` : `${schedLabel} 도착 예정 기준`}</p>
            <p className="sf num mt-2 text-display leading-none text-accent">{leaveAt(land)}<small className="ml-2 text-title text-ink-2">출발</small></p>
          </div>
        </div>
        <div className="mt-8">
          {rd ? (
            <DetailTabs items={[{ id: "arr-tiers", label: "비행기가 지연됐을 때 마중 나설 시각이 궁금하신가요?", body: (
              <>
                <p className="mb-6 text-body text-ink-2">보통 예정보다 {p50 < 0 ? `${-p50}분 일찍` : p50 > 0 ? `${p50}분 늦게` : "제시간에"}, 10편 중 9편은 {p90}분 안에 와요</p>
                <Tiers items={[
                  { label: `${clock(sched)} 도착 예정`, value: leaveAt(sched), unit: "출발", note: "예정 시각에 오면" },
                  { label: `보통 ${clock(sched + p50)} 도착`, value: leaveAt(sched + p50), unit: "출발", note: "10편 중 5편" },
                  { label: `늦어도 ${clock(sched + p90)} 도착`, value: leaveAt(sched + p90), unit: "출발", note: "10편 중 9편", pick: "넉넉히" },
                ]} />
              </>
            ) }]} />
          ) : <p className="text-ink-2">도착 기록이 적은 노선 · 예정 시각 기준 {leaveAt(sched)} 출발</p>}
        </div>
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록 · 항공정보포털 {ap.from.slice(0, 4)}.{+ap.from.slice(4, 6)}~{ap.to.slice(0, 4)}.{+ap.to.slice(4, 6)} 도착 기록</Src>
      </Band>}
      {who === "me" && <Band eyebrow="탑승객" title="약속 시간 계산">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-wrap content-start gap-x-6 gap-y-5 py-2">
            <label className={lab}>약속 시각<input type="time" value={meet} onChange={(e) => setMeet(e.target.value)} className={timeField} /></label>
            <MinInput label="공항에서 나오는 데(분)" value={out} onChange={setOut} className={field} labelClass={lab} />
            <MinInput label="약속 장소까지(분)" value={move} onChange={setMove} className={field} labelClass={lab} />
          </div>
          <div className={panel}>
            <p className="text-body text-ink-3">약속 장소 도착</p>
            <p className={`sf num mt-2 text-display leading-none  ${left >= 0 ? "text-ink" : "text-bad"}`}>{left >= 0 ? <>약속 {dur(left)}<small className="ml-2 text-title text-ink-2">전</small></> : <>{dur(-left)}<small className="ml-2 text-title text-ink-2">늦어요</small></>}</p>
          </div>
        </div>
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록</Src>
      </Band>}
    </div>
  );
}

/** 분 입력칸(12/11): 지운 칸을 0으로 채우면 이어서 친 60이 060이 돼서, 지운 동안은 빈칸으로 두고 계산만 0으로 한다.
 *  한 시간이 넘으면 칸 아래에 "1시간 20분"으로 풀어 보여 준다 */
function MinInput({ label, value, onChange, className, labelClass }: { label: string; value: number; onChange: (m: number) => void; className: string; labelClass: string }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt((t) => (t === "" ? 0 : +t) === value ? t : String(value)); }, [value]);
  return (
    <label className={labelClass}>{label}
      <input type="number" inputMode="numeric" min={0} step={5} value={txt}
        onChange={(e) => { const t = e.target.value.replace(/^0+(?=\d)/, ""); setTxt(t); onChange(t === "" ? 0 : Math.max(0, Math.round(+t) || 0)); }}
        onBlur={() => { if (txt === "") setTxt("0"); }}
        className={className} />
      {value >= 60 && <span className="num -mt-1 text-small font-normal text-ink-3">{dur(value)}</span>}
    </label>
  );
}

/** 실시간 운항 한 줄: 상태·게이트·변경 시각(원천이 준 것만) */
const LIVE_KO: Record<string, string> = { DEPARTED: "출발함", ARRIVED: "도착함", LANDED: "착륙함", CANCELLED: "결항", DELAYED: "지연", BOARDING: "탑승 중", UNANNOUNCED: "출발 전", OPEN: "출발 준비" };
const POS_WHY: Partial<Record<PosState, string>> = { landed: "도착 후 위치 종료", before: "내 편 출발 전", lost: "위치 수신 대기" };
/** 지도 위 한 줄: 지금 이 기체가 뭘 하는 중인지(12/11: 첫 편·도착한 편에도 '앞 편 마치고 오는 중'이 나오던 것) */
function mapNote(r: Leg, prev: Leg | null, today: boolean, ko: (c: string | null) => string): string {
  if (!today) return "그날 이 기체가 다닌 길";
  if (r.arr_actual_at) return `${hm(r.arr_actual_at)} ${ko(r.arr_airport)} 도착`;
  if (r.dep_actual_at) return `${ko(r.arr_airport)}로 비행 중`;
  if (!prev) return "오늘 첫 비행 · 앞 편 없음";
  if (prev.arr_actual_at) return `앞 편 ${prev.flight_no} ${hm(prev.arr_actual_at)} 도착 · 출발 준비 중`;
  if (!prev.dep_actual_at) return `앞 편 ${prev.flight_no} ${hm(prev.dep_sched_at)} 출발 예정 · 늦게 오면 내 편도 늦음`;
  return `앞 편 ${prev.flight_no} 운항 중 · 늦게 오면 내 편도 늦음`;
}
function LiveLine({ f, why }: { f: LiveFlight; why: PosState }) {
  const bits = [f.status && (LIVE_KO[f.status] ?? f.status), f.terminal && `터미널 ${f.terminal}`, f.gate && `게이트 ${f.gate}`, f.stand && `주기장 ${f.stand}`,
    f.changedAt && `변경 ${kstHm(f.changedAt)}`, f.completedAt && `완료 ${kstHm(f.completedAt)}`].filter(Boolean);
  return (
    <p className="num mt-2 text-small text-ink-2">
      실시간 운항 · {bits.join(" · ") || "상세 정보 없음"}
      {POS_WHY[why] && <span className="text-ink-3"> · {POS_WHY[why]}</span>}
    </p>
  );
}
