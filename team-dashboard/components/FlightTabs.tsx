"use client";

// 출발 전 · 공항에서 · 도착: 같은 "내 비행기"(편명+비행일)를 보고 각 단계 질문에 답한다 (HTML 1차안과 같은 계산·문구)
import { useEffect, useMemo, useState } from "react";
import type { Airports, History, Leg, Questions, Satellite, WxTurn } from "@/lib/types";
import { clock, dayLabel, delayTone, dur, estTag, hm, mins, shift } from "@/lib/words";
import { Band, Card, Headline, HeroCard, KpiTile, Specs, Src, Tiers } from "@/components/ui";
import { LegMap, type LiveView } from "@/components/LegMap";
import { kstHm, todayKst, type LiveFlight } from "@/lib/live";
import { CascadeGraph } from "@/components/CascadeGraph";
import { BoardingPass } from "@/components/BoardingPass";
import { FidsBoard } from "@/components/FidsBoard";
import { DepartureBoard } from "@/components/DepartureBoard";
import { WxNotice } from "@/components/WxWarning";
import { cascadeOrigin, computeCascade } from "@/lib/cascade";
import { TURN, turnBucket } from "@/lib/questions";

type Ctx = { h: History; AP: Airports; ROT: Record<string, Leg[]>; DAYS: string[]; day: string; cur: Leg; goDay: (d: string, fno?: string) => void; SAT: Satellite | null; Q?: Questions | null };
const koOf = (AP: Airports) => (c: string | null) => (c ? AP[c]?.ko ?? c : "");
const KACS = (days: string[]) => `한국공항공사 API · ${days.length > 1 ? `${dayLabel(days[0])}~${dayLabel(days[days.length - 1])}` : dayLabel(days[0])} · 15분 초과 지연`;
/** 오늘 편이면 실시간 운항 API(/api/live/flight)를 15초마다 읽는다. 꺼져 있거나(404) 실패하면 null → 과거 운항 재생 그대로 */
function useLiveFlight(flightNo: string, day: string): LiveFlight | null {
  const [f, setF] = useState<LiveFlight | null>(null);
  useEffect(() => {
    setF(null);
    // 개인 사이트 사본은 실시간 위치를 쓰지 않는다(팀 서버 API 없음)
    if (process.env.NEXT_PUBLIC_BASE_PATH !== undefined || day !== todayKst()) return;
    let stop = false;
    const load = () => fetch(`/api/live/flight?no=${encodeURIComponent(flightNo)}&date=${day}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((x: { flights?: LiveFlight[] }) => { if (!stop) setF(x.flights?.[0] ?? null); })
      .catch((e: Error) => { if (!stop) { setF(null); if (e.message !== "404") console.info("실시간 운항을 못 받음:", e.message); } });
    load();
    const t = setInterval(load, 15000);
    return () => { stop = true; clearInterval(t); };
  }, [flightNo, day]);
  return f;
}

// 전광판 상태 글자(영문)
const boardStatus = (d: number | null | undefined) => (d == null ? "SCHEDULED" : d > 15 ? `DELAYED +${Math.round(d)}` : "ON TIME");
const legsOf = (rows: Leg[], r: Leg) => rows.filter((x) => x.reg_no === r.reg_no).sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1));

export function LeaveTab({ h, AP, ROT, DAYS, day, cur, goDay, SAT, Q }: Ctx) {
  const ko = koOf(AP);
  const r = cur, d = r.dep_delay_gate_est_min;
  const legs = legsOf(ROT[day], r), i = legs.indexOf(r), prev = i > 0 ? legs[i - 1] : null;
  const live = useLiveFlight(r.flight_no, day);
  const liveView: LiveView | null = live ? { position: live.position } : null;
  const chain = useMemo(() => computeCascade(legs), [legs]);
  // 경보 카드(TurnWx)와 같은 조건: 준비 시간 40분 이하 구간 + 출발 공항 경보 중이면 답 카드도 '확인'을 말한다
  const tb = r.sched_turnaround_min, wxNow = (r.dep_wx_warning ?? "").trim();
  const tightWx = !!r.prev_flight && tb != null && tb >= 15 && tb <= 240 && turnBucket(tb) === TURN[0] && !!wxNow;
  const carried = (r.carried_delay_min ?? 0) > 0 && ["propagated", "external"].includes(r.delay_origin_type);
  const on = (dd: string) => ROT[dd]?.find((x) => x.flight_no === r.flight_no && x.dep_airport === r.dep_airport);
  // 같은 편명은 매일 같은 번호로 뜬다 → 어제와 지난주 같은 요일만 비교(요일마다 경향이 달라서)
  const cmp = (label: string, dd: string) => {
    const x = on(dd), m = x?.dep_delay_gate_est_min;
    const ok = m != null, loading = !ROT[dd] && DAYS.includes(dd);
    return <KpiTile key={label} label={`${label} · ${dayLabel(dd)}`} value={ok ? `${Math.max(0, Math.round(m!))}` : loading ? "불러오는 중" : "기록 없음"} unit={ok ? "분 늦음" : undefined}
      tone={ok ? delayTone(m) : undefined} note={ok ? (m! <= 15 ? "제때" : "지연") : undefined} />;
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 맨 위 = 왼쪽 출발 전광판(내 편 줄이 켜지고 결론이 펼쳐짐) · 오른쪽 내 비행기 지도. 좁은 화면에선 위아래 */}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <DepartureBoard legs={legs} r={r} ko={ko} day={day}
            action={d == null ? undefined : d <= 15 ? (tightWx ? "경보 중 · 출발 시각 다시 확인" : "예정대로 공항에 가세요") : d <= 45 ? "탑승 시각은 항공사 안내로 한 번 더 확인하세요" : "많이 늦어요. 공항 탭에서 다른 비행기도 보세요"} />
          <WxNotice leg={r} ko={ko} />
        </div>
        <Card title="내 비행기 위치">
          <LegMap key={r.flight_no + day} legs={legs} chain={chain} cur={r} AP={AP} live={liveView} pass={(close) => <BoardingPass r={r} ko={ko} compact onClose={close} />} />
          {live && <LiveLine f={live} />}
          <Src>{KACS([day])}</Src>
        </Card>
      </div>

      {/* 아래 = 왜 그런지(준비 시간 × 경보) · 평소(어제·지난주) */}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {Q?.wx_turn && <TurnWx r={r} q={Q.wx_turn} ko={ko} />}
        <Card title={`${r.flight_no} 어제 · 지난주 같은 요일`}>
          <div className="grid grid-cols-2 gap-3">{cmp("어제", shift(day, -1))}{cmp("지난주 같은 요일", shift(day, -7))}</div>
          <Src>{KACS(DAYS)}</Src>
        </Card>
      </div>
    </div>
  );
}

// 준비 시간 × 출발 공항 경보: 이 편과 준비 시간 구간이 같은 편들의 지연률을 경보 없을 때·경보 중으로 나눠 보여 준다.
// 숫자는 /api/questions 가 RDS 회전 스냅샷(경보 수집 시작 뒤 모든 날)으로 매일 다시 계산. 한 칸이 30편 미만이면 안 보인다
function TurnWx({ r, q, ko }: { r: Leg; q: WxTurn; ko: (c: string | null) => string }) {
  const t = r.sched_turnaround_min;
  if (!r.prev_flight || t == null || t < 15 || t > 240) return null;
  const b = turnBucket(t), now = (r.dep_wx_warning ?? "").trim();
  const cell = (w: boolean) => q.cells.find((c) => c.buf === b && c.warn === w);
  const calm = cell(false), wx = cell(true);
  if (!calm || !wx || calm.n < 30 || wx.n < 30) return null;
  const pct = (a: number, n: number) => `${Math.round((100 * a) / n)}`;
  const mine = now ? wx : calm;
  const ten = mine.in_n >= 20 ? (mine.in_late / mine.in_n >= 0.95 ? 10 : Math.min(9, Math.round((10 * mine.in_late) / mine.in_n))) : null;
  const inLate = (r.prev_arr_delay_min ?? 0) > 15;
  // 승객이 바로 할 일로 말한다(12/7 멘토링: 확률보다 행동 문구). 구간·지금 경보 여부로 정한다
  const short = b === TURN[0], long = b === TURN[2];
  const say = short && now ? <>준비 시간이 짧고 출발 공항에 경보가 있어요. <span className="text-bad">늦을 수 있으니</span> 공항 가기 전에 출발 시각을 한 번 더 확인하세요.</>
    : short ? <>준비 시간이 짧아서 앞 비행기가 늦으면 <span className="text-bad">이 편도 늦기 쉬워요</span>. 앞 비행기 도착을 확인하세요.</>
    : long && now ? <>출발 공항에 경보가 있지만 준비 시간이 넉넉해서 <span className="text-ok">짧은 편보다 경보 영향이 작아요</span>.</>
    : long ? <>준비 시간이 넉넉해서 앞 비행기가 조금 늦어도 <span className="text-ok">제시간에 뜰 가능성이 높아요</span>.</>
    : now ? <>출발 공항에 경보가 있어요. 경보가 있으면 이 준비 시간대 편이 <span className="text-bad">더 자주 늦었어요</span>.</>
    : <>지금은 출발 공항에 경보가 없어요. 경보가 뜨면 늦을 수 있으니 출발 전에 확인하세요.</>;
  return (
    <Card title={`준비 시간 ${t}분 · ${ko(r.dep_airport)} 공항경보`}>
      <p className="text-[16px] font-medium text-ink">{say}</p>
      <p className="mt-2 text-[15px] text-ink-2">
        앞 비행기({r.prev_flight}) 도착 예정부터 이 편 출발 예정까지 <b className="text-ink">{t}분</b>이에요({b}).
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <KpiTile label="경보 없을 때" value={pct(calm.late, calm.n)} unit="% 늦음" note={`${calm.n.toLocaleString()}편${now ? "" : " · 지금 이 경우"}`} />
        <KpiTile label="출발 공항 경보 중" value={pct(wx.late, wx.n)} unit="% 늦음" tone="warn" note={`${wx.n.toLocaleString()}편${now ? ` · 지금 ${now.split(",").join("·")} 경보` : ""}`} />
      </div>
      {ten != null && (
        <p className="mt-3 text-[15px] text-ink-2">
          {inLate ? "앞 비행기가 늦게 왔어요. " : ""}앞 비행기가 15분 넘게 늦게 온 날, 이 준비 시간이면 {ten >= 10 ? <b className="text-ink">거의 모두</b> : <>10편 중 <b className="text-ink">{ten}편</b>이</>} 그대로 늦었어요{now ? "(경보 중)" : ""}.
        </p>
      )}
      <Src>한국공항공사 API 회전 기록 · {dayLabel(q.period.from)}~{dayLabel(q.period.to)} · 경보 = 출발 예정 시각의 기상청 공항경보(윈드시어 포함) · 15분 초과 지연</Src>
    </Card>
  );
}

// 공항에서: 맨 위 카드(왼쪽 큰 예상 출발 시각 · 오른쪽 얼마나·왜 + 제원 줄, 양옆 파랑 사선) → 회색 띠(예상 대기 세 카드) → 흰 띠(같은 노선 다음 비행기 = 공항 출발 안내판)
export function AirportTab({ h, AP, ROT, day, cur }: Ctx) {
  const ko = koOf(AP);
  const r = cur, d = r.dep_delay_gate_est_min, t = r.delay_origin_type, pd = r.prev_arr_delay_min ?? 0;
  const late = d != null && d > 15;
  const carried = ["propagated", "external"].includes(t) && (r.carried_delay_min ?? 0) > 0;
  const a = late ? `${Math.round(d!)}분 늦게 떠요` : "늦지 않았어요";
  let b = "예정대로 준비하세요", lead: React.ReactNode = null;
  if (late && carried) {
    // 앞 편이 제때(5분 이하) 왔는데 넘어온 지연이 있으면 준비 시간이 짧은 탓
    b = pd > 5 ? `앞 비행기가 ${dur(pd)} 늦게 와서` : "앞 편 뒤 준비 시간이 짧아서";
    const o = cascadeOrigin(computeCascade(legsOf(ROT[day], r)), r.flight_no);
    lead = <>{r.prev_flight}편 {hm(r.prev_arr_actual_at)} 도착 → 이 편 {hm(r.dep_sched_at)} 출발 예정 · {dur(r.carried_delay_min ?? 0)} 넘어옴{o && o.hops > 1 ? ` · ${o.origin.leg.flight_no}편부터 ${o.hops}편째` : ""}</>;
  } else if (late && t === "first_leg") { b = "오늘 첫 비행이에요"; lead = "앞 비행기 탓은 아니에요"; }
  else if (late && t === "unknown") b = "이유는 기록이 없어요";
  else if (late) { b = "이 편에서 늦어졌어요"; lead = "앞 비행기는 제때 왔어요"; }

  const hr = h.route_hour.find((x) => x.dep === ko(r.dep_airport) && x.arr === ko(r.arr_airport) && x.h === +r.dep_sched_at.slice(11, 13));
  const p50 = hr ? Math.max(0, Math.round(hr.p50)) : null, p90 = hr ? Math.max(0, Math.round(hr.p90)) : null;
  const t0 = mins(r.dep_sched_at) ?? 0;
  const alts = ROT[day].filter((x) => x !== r && x.dep_airport === r.dep_airport && x.arr_airport === r.arr_airport && (mins(x.dep_sched_at) ?? 0) >= t0 - 30)
    .sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1)).slice(0, 5);

  return (
    <div className="flex flex-col gap-6">
      <HeroCard tone={delayTone(d)} stat={d == null ? hm(r.dep_sched_at) : clock(t0 + Math.max(0, d))}
        statNote={d == null ? "출발 예정" : `예상 출발 · 예정 ${hm(r.dep_sched_at)}`}>
        <Headline eyebrow={`${r.flight_no} · 지연 원인`} a={a} b={b} lead={lead} />
        <Specs rows={[["구간", `${ko(r.dep_airport)} → ${ko(r.arr_airport)}`], ["앞 편", r.prev_flight ? `${r.prev_flight} · ${hm(r.prev_arr_actual_at)} 도착` : "없음(첫 비행)"], ["기체", r.reg_no], ["상태", <span key="s" className={TONE_CLS[delayTone(d) ?? "ok"]}>{boardStatus(d)}</span>]]} />
        {d != null && d > 45 && <a href="#alts" className="btn mt-6 inline-flex h-11 items-center bg-accent px-6 text-accent-ink hover:bg-accent-strong">같은 노선 다음 비행기</a>}
      </HeroCard>
      <WxNotice leg={r} ko={ko} />
      <Band eyebrow="예상 대기 시간" title={p90 != null ? `보통 ${p90}분 안에 떠요` : "지난 기록 부족"}>
        {p90 != null && p50 != null ? (
          <>
            <p className="-mt-2 mb-6 text-[16px] text-ink-2">이 시간대 {ko(r.dep_airport)} → {ko(r.arr_airport)} 지난 기록</p>
            <Tiers items={[
              { label: "절반은", value: `${p50}`, unit: "분 안", note: "10대 중 5대" },
              { label: "대부분", value: `${p90}`, unit: "분 안", note: "10대 중 9대" },
              { label: "이 비행기", value: d == null ? "-" : `${Math.max(0, Math.round(d))}`, unit: d == null ? undefined : "분", note: d == null ? "출발 기록 없음" : late ? "늦게 출발" : "제때 출발", pick: "지금", tone: delayTone(d) },
            ]} />
          </>
        ) : <p className="text-ink-2">이 노선 이 시간대는 기록이 적어요</p>}
        <Src>항공정보포털 · {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}{hr ? ` · ${hr.flights.toLocaleString()}편` : ""}</Src>
      </Band>
      <div id="alts" className="scroll-mt-40">
        <Band white eyebrow="같은 노선 다음 비행기" title={alts.length ? `${ko(r.arr_airport)} 가는 비행기 ${alts.length}편` : "다음 비행기 없음"}>
          {alts.length ? (
            <FidsBoard rows={alts} ko={ko} />
          ) : <p className="text-ink-2">이날 {ko(r.arr_airport)} 가는 다음 비행기는 없어요</p>}
          <Src>{KACS([day])}</Src>
        </Band>
      </div>
    </div>
  );
}

const TONE_CLS = { ok: "text-ok", warn: "text-warn", bad: "text-bad" } as const;
const EXIT = 15;
// 도착: 맨 위 카드(왼쪽 큰 도착장 시각 · 오른쪽 예정 대비 + 제원 줄) → 마중/탑승객 알약 탭(고른 것 먹색) → 회색 띠(왼쪽 입력 · 오른쪽 결과 카드) → 세 카드
export function ArriveTab({ h, AP, cur }: Ctx) {
  const ko = koOf(AP);
  const r = cur, land = mins(r.arr_actual_at || r.arr_sched_at) ?? 0, sched = mins(r.arr_sched_at) ?? 0;
  const diff = r.arr_actual_at ? land - sched : null;
  const [meet, setMeet] = useState(() => clock(Math.ceil((land + 90) / 30) * 30));
  const [out, setOut] = useState(15), [move, setMove] = useState(40);
  // 마중: 집 → 공항, 주차·도착장까지 걸리는 시간을 넣으면 언제 나서면 되는지
  const [drive, setDrive] = useState(40), [walk, setWalk] = useState(10);
  const rd = h.route_arr_delay.find((x) => x.dep === ko(r.dep_airport) && x.arr === ko(r.arr_airport));
  const p50 = rd ? Math.round(rd.p50) : 0, p90 = rd ? Math.round(rd.p90) : 0;
  const ap = h.arr_delay_period ?? h.period;
  const leaveAt = (arrMin: number) => clock(arrMin + 5 + EXIT - drive - walk);
  useEffect(() => { setMeet(clock(Math.ceil((land + 90) / 30) * 30)); }, [land]);
  const [mh, mm] = meet.split(":").map(Number);
  const left = mh * 60 + mm - (land + 5 + out + move);
  // 폭은 칸마다 따로(같은 줄에 w-28·w-36이 같이 붙으면 CSS 순서로 하나만 먹는다). 시각 칸은 "오후 06:00" + 시계 아이콘이 다 들어가게
  const field = "num h-11 w-28 rounded-[4px] border border-line-strong bg-surface px-3 text-[18px] font-medium text-ink focus:border-ink";
  const timeField = field.replace("w-28", "w-[184px]");
  const lab = "flex flex-col gap-2 text-[14px] font-medium text-ink-2";
  const panel = "lift flex flex-col justify-center rounded-[16px] bg-surface px-6 py-7 text-ink md:px-8";
  // 계산기 두 개가 누구용인지 안 보여서 먼저 고르게 한다(기본 = 마중, 타고 오는 사람은 비행 중이라 덜 씀)
  const [who, setWho] = useState<"pick" | "me">("pick");
  return (
    <div className="flex flex-col gap-6">
      <HeroCard stat={clock(land + 5 + EXIT)} statNote="도착장 예상">
        <Headline eyebrow={`${r.flight_no} · ${ko(r.arr_airport)} 도착`}
          a={diff == null ? `${hm(r.arr_sched_at)} 도착 예정` : diff > 5 ? `예정보다 ${dur(diff)} 늦게` : diff < -5 ? `예정보다 ${dur(-diff)} 일찍` : "예정대로 왔어요"}
          lead={`${r.arr_actual_at ? `${hm(r.arr_actual_at)} 착륙${estTag(r.arr_time_source)}` : `${hm(r.arr_sched_at)} 도착 예정`} + 내려서 나오기까지 약 ${5 + EXIT}분`} />
        <Specs rows={[["구간", `${ko(r.dep_airport)} → ${ko(r.arr_airport)}`], ["도착 예정", hm(r.arr_sched_at)], ["착륙", r.arr_actual_at ? `${hm(r.arr_actual_at)}${estTag(r.arr_time_source)}` : "아직"], ["상태", r.arr_actual_at ? "LANDED" : "EXPECTED"]]} />
      </HeroCard>
      <div role="radiogroup" aria-label="보는 사람" className="flex gap-2">
        {([["pick", "마중"], ["me", "탑승객"]] as const).map(([k, label]) => (
          <button key={k} role="radio" aria-checked={who === k} onClick={() => setWho(k)}
            className={`h-11 rounded-full px-6 text-[16px] font-medium ${who === k ? "bg-ink text-surface" : "border border-line-strong text-ink hover:border-ink"}`}>{label}</button>
        ))}
      </div>
      {who === "pick" && <Band eyebrow="마중" title="집에서 나설 시각">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-wrap content-start gap-x-6 gap-y-5 py-2">
            <label className={lab}>공항까지(분)<input type="number" min={0} step={5} value={drive} onChange={(e) => setDrive(+e.target.value || 0)} className={field} /></label>
            <label className={lab}>주차·도착장까지(분)<input type="number" min={0} step={5} value={walk} onChange={(e) => setWalk(+e.target.value || 0)} className={field} /></label>
          </div>
          <div className={panel}>
            <p className="text-[15px] text-ink-3">{r.arr_actual_at ? `${hm(r.arr_actual_at)} 착륙${estTag(r.arr_time_source)} 기준` : `${hm(r.arr_sched_at)} 도착 예정 기준`}</p>
            <p className="sf num mt-2 text-[64px] leading-none text-accent md:text-[80px]">{leaveAt(land)}<small className="ml-2 text-[22px] text-ink-2">출발</small></p>
          </div>
        </div>
        {rd ? (
          <div className="mt-8">
            <p className="mb-6 text-[16px] text-ink-2">{ap.from === h.period.from ? "" : "최근 1년 "}{ko(r.dep_airport)} → {ko(r.arr_airport)} · 보통 예정보다 {p50 < 0 ? `${-p50}분 일찍` : p50 > 0 ? `${p50}분 늦게` : "제시간에"}, 10편 중 9편은 {p90}분 이내 도착</p>
            <Tiers items={[
              { label: "예정대로 오면", value: leaveAt(sched), unit: "출발", note: `${hm(r.arr_sched_at)} 도착 예정` },
              { label: "보통", value: leaveAt(sched + p50), unit: "출발", note: "10편 중 5편 기준" },
              { label: "여유 있게", value: leaveAt(sched + p90), unit: "출발", note: "10편 중 9편 기준", pick: "넉넉히" },
            ]} />
          </div>
        ) : <p className="mt-6 text-ink-2">도착 기록이 적은 노선 · 예정 시각 기준 {leaveAt(sched)} 출발</p>}
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록 · 항공정보포털 {ap.from.slice(0, 4)}.{+ap.from.slice(4, 6)}~{ap.to.slice(0, 4)}.{+ap.to.slice(4, 6)} 도착 기록</Src>
      </Band>}
      {who === "me" && <Band eyebrow="탑승객" title="약속 시간 계산">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-wrap content-start gap-x-6 gap-y-5 py-2">
            <label className={lab}>약속 시각<input type="time" value={meet} onChange={(e) => setMeet(e.target.value)} className={timeField} /></label>
            <label className={lab}>공항에서 나오는 데(분)<input type="number" min={0} step={5} value={out} onChange={(e) => setOut(+e.target.value || 0)} className={field} /></label>
            <label className={lab}>약속 장소까지(분)<input type="number" min={0} step={5} value={move} onChange={(e) => setMove(+e.target.value || 0)} className={field} /></label>
          </div>
          <div className={panel}>
            <p className="text-[15px] text-ink-3">{left >= 0 ? "약속까지" : "약속에"}</p>
            <p className={`sf num mt-2 text-[56px] leading-none md:text-[72px] ${left >= 0 ? "text-ink" : "text-bad"}`}>{dur(Math.abs(left))}<small className="ml-2 text-[22px] text-ink-2">{left >= 0 ? "남아요" : "늦어요"}</small></p>
          </div>
        </div>
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록</Src>
      </Band>}
    </div>
  );
}

/** 실시간 운항 한 줄: 상태·게이트·변경 시각(원천이 준 것만) */
function LiveLine({ f }: { f: LiveFlight }) {
  const bits = [f.status, f.terminal && `터미널 ${f.terminal}`, f.gate && `게이트 ${f.gate}`, f.stand && `주기장 ${f.stand}`,
    f.changedAt && `변경 ${kstHm(f.changedAt)}`, f.completedAt && `완료 ${kstHm(f.completedAt)}`].filter(Boolean);
  return (
    <p className="num mt-2 text-sm text-ink-2">
      실시간 운항 · {bits.join(" · ") || "상세 정보 없음"}
      {!f.position && <span className="text-ink-3"> · 위치는 확인된 관측이 없어 표시하지 않아요</span>}
    </p>
  );
}
