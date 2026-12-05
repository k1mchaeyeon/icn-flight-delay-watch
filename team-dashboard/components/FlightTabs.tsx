"use client";

// 출발 전 · 공항에서 · 도착: 같은 "내 비행기"(편명+비행일)를 보고 각 단계 질문에 답한다 (HTML 1차안과 같은 계산·문구)
import { useEffect, useMemo, useState } from "react";
import type { Airports, History, Leg, Satellite } from "@/lib/types";
import { clock, dayLabel, delayTone, dur, estTag, hm, mins, shift } from "@/lib/words";
import { Card, KpiTile, Src, Verdict } from "@/components/ui";
import { LegMap, type LiveView } from "@/components/LegMap";
import { kstHm, todayKst, type LiveFlight } from "@/lib/live";
import { CascadeGraph } from "@/components/CascadeGraph";
import { BoardingPass } from "@/components/BoardingPass";
import { FidsBoard } from "@/components/FidsBoard";
import { WxNotice } from "@/components/WxWarning";
import { cascadeOrigin, computeCascade } from "@/lib/cascade";

type Ctx = { h: History; AP: Airports; ROT: Record<string, Leg[]>; DAYS: string[]; day: string; cur: Leg; goDay: (d: string, fno?: string) => void; SAT: Satellite | null };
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

export function LeaveTab({ h, AP, ROT, DAYS, day, cur, goDay, SAT }: Ctx) {
  const ko = koOf(AP);
  const r = cur, d = r.dep_delay_gate_est_min;
  const legs = legsOf(ROT[day], r), i = legs.indexOf(r), prev = i > 0 ? legs[i - 1] : null;
  const live = useLiveFlight(r.flight_no, day);
  const liveView: LiveView | null = live ? { position: live.position } : null;
  const chain = useMemo(() => computeCascade(legs), [legs]);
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
      <Verdict tone={delayTone(d)} label={`${r.flight_no} · ${hm(r.dep_sched_at)} 출발 예정`} status={boardStatus(d)}
        value={d == null ? undefined : d <= 15 ? undefined : `${Math.round(d)}`} unit="분"
        title={d == null ? "출발 기록이 없어요" : d <= 15 ? "제때 떠요" : "늦게 떠요"}
        reason={d != null && d > 15 ? (carried ? `앞 비행기(${r.prev_flight})가 ${dur(r.prev_arr_delay_min ?? 0)} 늦게 도착했어요${estTag(r.prev_arr_source)}` : "앞 비행기는 제때 왔어요. 이 편에서 늦어졌어요") : prev && r.prev_flight ? `앞 비행기(${r.prev_flight})가 ${(r.prev_arr_delay_min ?? 0) > 5 ? `${dur(r.prev_arr_delay_min ?? 0)} 늦게` : "제때"} 도착했어요` : "오늘 이 비행기의 첫 비행이에요"}
        action={d == null ? undefined : d <= 15 ? "예정대로 공항에 가세요" : d <= 45 ? "탑승 시각은 항공사 안내로 한 번 더 확인하세요" : "많이 늦어요. 공항 탭에서 다른 비행기도 보세요"} />
      <WxNotice leg={r} ko={ko} />


      <Card title="내 비행기 위치 · 지연 도미노">
          <LegMap key={r.flight_no + day} legs={legs} chain={chain} cur={r} AP={AP} live={liveView} pass={(close) => <BoardingPass r={r} ko={ko} compact onClose={close} />} />
          {live && <LiveLine f={live} />}
          <Src>{KACS([day])}</Src>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title={`${r.flight_no} 어제 · 지난주 같은 요일`}>
          <div className="grid grid-cols-2 gap-3">{cmp("어제", shift(day, -1))}{cmp("지난주 같은 요일", shift(day, -7))}</div>
          <Src>{KACS(DAYS)}</Src>
        </Card>
      <Card title="이 비행기 오늘 일정">
        <FidsBoard rows={legs} ko={ko} mine={r} route />
        <Src>{KACS([day])} · {r.reg_no}</Src>
      </Card>
      </div>

      <Domino legs={legs} r={r} ko={ko} />
    </div>
  );
}

// 지연 도미노 + 가정(what-if): "만약 이 편이 N분 더 늦으면 내 비행기는?"
function Domino({ legs, r, ko }: { legs: Leg[]; r: Leg; ko: (c: string | null) => string }) {
  const before = legs.slice(0, legs.indexOf(r) + 1);
  const [pick, setPick] = useState(""), [extra, setExtra] = useState(0);
  const what = before.some((l) => l.flight_no === pick) ? pick : before[0]?.flight_no ?? "";
  useEffect(() => { setPick(""); setExtra(0); }, [r]);
  const base = useMemo(() => computeCascade(legs), [legs]);
  const chain = useMemo(() => computeCascade(legs, extra && what ? { [what]: extra } : {}), [legs, what, extra]);
  const mine = chain.find((c) => c.leg === r), mineBase = base.find((c) => c.leg === r);
  const moved = mine && mineBase ? Math.round(mine.depDelayMin - mineBase.depDelayMin) : 0;
  const hops = chain.filter((c) => c.carriedMin > 0).length;
  const field = "num h-11 md:h-8 rounded-[6px] border border-line-strong bg-surface px-2 text-[15px] text-ink";

  return (
    <Card title="지연 도미노 · 만약에" right={<span>오늘 {hops}번 넘어옴</span>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[15px] text-ink-2">
        <span>만약</span>
        <select aria-label="가정할 편" value={what} onChange={(e) => setPick(e.target.value)} className={field}>
          {before.map((l) => <option key={l.flight_no + l.dep_sched_at} value={l.flight_no}>{l.flight_no} ({hm(l.dep_sched_at)})</option>)}
        </select>
        <span>편이</span>
        <input type="range" min={0} max={90} step={5} value={extra} onChange={(e) => setExtra(+e.target.value)} aria-label="더 늦어지는 시간(분)" className="h-11 w-32 accent-[var(--accent)] md:h-auto" />
        <span className="num w-24 text-ink">{extra}분 더 늦으면</span>
        {extra > 0 && <span className="font-medium text-ink">→ 내 비행기 {moved > 0 ? <span className="text-bad">{dur(moved)} 더 늦어요</span> : <span className="text-ok">그대로예요</span>}</span>}
      </div>
      <CascadeGraph chain={chain} myFlight={r.flight_no} ko={ko} />
      <Src>한국공항공사 API · {r.flight_date} · {r.reg_no}</Src>
    </Card>
  );
}

export function AirportTab({ h, AP, ROT, day, cur }: Ctx) {
  const ko = koOf(AP);
  const r = cur, d = r.dep_delay_gate_est_min, t = r.delay_origin_type;
  let ans: React.ReactNode, why: React.ReactNode = null;
  if (d == null || d <= 15) ans = <span className="text-ok">늦지 않았어요</span>;
  else if (["propagated", "external"].includes(t) && (r.carried_delay_min ?? 0) > 0) {
    ans = <>앞 비행기가 <span className="text-bad">{dur(r.prev_arr_delay_min ?? 0)}</span> 늦게 도착해서 늦어요</>;
    const o = cascadeOrigin(computeCascade(legsOf(ROT[day], r)), r.flight_no);
    why = <>{r.prev_flight}편 {hm(r.prev_arr_actual_at)} 도착 → 이 편 {hm(r.dep_sched_at)} 출발 예정{o && o.hops > 1 ? ` · ${o.origin.leg.flight_no}편부터 ${o.hops}편째 밀림` : ""}</>;
  } else if (t === "first_leg") ans = <>오늘 첫 비행이라 앞 비행기 탓은 아니에요</>;
  else if (t === "unknown") ans = "앞 비행기 기록이 없어서 이유를 모르겠어요";
  else { ans = <>앞 비행기는 제때 왔어요</>; why = <>그런데도 {dur(d)} 늦게 떴어요.</>; }

  const hr = h.route_hour.find((x) => x.dep === ko(r.dep_airport) && x.arr === ko(r.arr_airport) && x.h === +r.dep_sched_at.slice(11, 13));
  const p50 = hr ? Math.max(0, Math.round(hr.p50)) : null, p90 = hr ? Math.max(0, Math.round(hr.p90)) : null;
  const t0 = mins(r.dep_sched_at) ?? 0;
  const alts = ROT[day].filter((x) => x !== r && x.dep_airport === r.dep_airport && x.arr_airport === r.arr_airport && (mins(x.dep_sched_at) ?? 0) >= t0 - 30)
    .sort((a, b) => (a.dep_sched_at < b.dep_sched_at ? -1 : 1)).slice(0, 5);

  return (
    <div className="flex flex-col gap-4">
      <Verdict tone={delayTone(d)} label={`${r.flight_no} · 지연 원인`} status={boardStatus(d)} value={d != null && d > 15 ? `${Math.round(d)}` : undefined} unit="분" title={ans} reason={why}
        action={d != null && d > 45 ? "아래에서 같은 노선 다음 비행기를 보세요" : undefined} />
      <WxNotice leg={r} ko={ko} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="예상 대기 시간">
          {p90 != null && p50 != null ? (
            <>
              <p className="text-[15px] font-semibold">
                {d != null && d > 15 ? <>지금 <span className={d > 45 ? "text-bad" : "text-warn"}>{dur(d)}</span> 늦었어요. 보통은 {p90}분을 넘기지 않아요</> : <>늦어져도 보통 {p90}분 안에는 떠요</>}
              </p>
              <p className="mt-1 text-[15px] text-ink-2">이 시간대 {ko(r.dep_airport)} → {ko(r.arr_airport)} 비행기 10대 중 9대가 {p90}분 안에, 절반은 {p50}분 안에 떠났어요.</p>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <KpiTile label="절반은" value={`${p50}`} unit="분 안" />
                <KpiTile label="10대 중 9대" value={`${p90}`} unit="분 안" />
                <KpiTile label="이 비행기" value={d == null ? "-" : `${Math.max(0, Math.round(d))}`} unit={d == null ? undefined : "분"} tone={delayTone(d)} />
              </div>
            </>
          ) : <p className="text-ink-2">이 노선은 지난 기록이 부족해요</p>}
          <Src>항공정보포털 · {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}{hr ? ` · ${hr.flights.toLocaleString()}편` : ""}</Src>
        </Card>
        <Card title="같은 노선 다음 비행기" right={<span>{alts.length ? `${alts.length}편` : "없음"}</span>}>
          {alts.length ? (
            <FidsBoard rows={alts} ko={ko} />
          ) : <p className="text-ink-2">이날은 {ko(r.arr_airport)} 가는 다음 비행기가 없어요</p>}
          <Src>{KACS([day])}</Src>
        </Card>
      </div>
    </div>
  );
}

const EXIT = 15;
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
  const leaveAt = (arrMin: number) => clock(arrMin + 5 + EXIT - drive - walk);
  useEffect(() => { setMeet(clock(Math.ceil((land + 90) / 30) * 30)); }, [land]);
  const [mh, mm] = meet.split(":").map(Number);
  const left = mh * 60 + mm - (land + 5 + out + move);
  const field = "num h-11 md:h-8 rounded-[6px] border border-line-strong bg-surface px-2.5 text-[15px] text-ink";
  return (
    <div className="flex flex-col gap-4">
      <Verdict tone={diff != null && diff > 15 ? "warn" : "ok"} label={`${r.flight_no} · ${ko(r.arr_airport)} 도착`} status={r.arr_actual_at ? "LANDED" : "EXPECTED"} value={clock(land + 5 + EXIT)}
        title="도착장 예상 시각" reason={`${r.arr_actual_at ? `${hm(r.arr_actual_at)} 착륙${estTag(r.arr_time_source)}` : `${hm(r.arr_sched_at)} 도착 예정`}${diff == null ? "" : diff > 5 ? ` · 예정보다 ${dur(diff)} 늦게` : diff < -5 ? ` · 예정보다 ${dur(-diff)} 일찍` : " · 예정대로"}`} />
      <Card title="약속 시간 계산">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm text-ink-2">약속 시각<input type="time" value={meet} onChange={(e) => setMeet(e.target.value)} className={field} /></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">공항에서 나오는 데(분)<input type="number" min={0} step={5} value={out} onChange={(e) => setOut(+e.target.value || 0)} className={`${field} w-28`} /></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">약속 장소까지(분)<input type="number" min={0} step={5} value={move} onChange={(e) => setMove(+e.target.value || 0)} className={`${field} w-28`} /></label>
        </div>
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록</Src>
        <p className="mt-4 text-xl font-semibold">{left >= 0 ? <>약속까지 <span className="text-ok">{dur(left)}</span> 남아요</> : <>약속에 <span className="text-bad">{dur(-left)}</span> 늦어요</>}</p>
      </Card>
      <Card title="마중 출발 시각">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm text-ink-2">공항까지(분)<input type="number" min={0} step={5} value={drive} onChange={(e) => setDrive(+e.target.value || 0)} className={`${field} w-28`} /></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">주차·도착장까지(분)<input type="number" min={0} step={5} value={walk} onChange={(e) => setWalk(+e.target.value || 0)} className={`${field} w-28`} /></label>
        </div>
        {r.arr_actual_at && (
          <p className="mt-4 text-xl font-semibold"><span className="text-ok">{leaveAt(land)}</span> 출발 <span className="text-[15px] font-normal text-ink-2">· {hm(r.arr_actual_at)} 착륙{estTag(r.arr_time_source)} 기준</span></p>
        )}
        {rd ? (
          <>
            <p className="mt-3 text-[15px] text-ink-2">{ko(r.dep_airport)} → {ko(r.arr_airport)} 노선은 보통 예정보다 {p50 < 0 ? `${-p50}분 일찍` : p50 > 0 ? `${p50}분 늦게` : "제시간에"} 도착하고, 10편 중 9편은 예정보다 {p90}분 이내로 도착해요.</p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <KpiTile label="예정대로 오면" value={leaveAt(sched)} unit="출발" note={`${hm(r.arr_sched_at)} 도착 예정`} />
              <KpiTile label="보통(10편 중 5편)" value={leaveAt(sched + p50)} unit="출발" />
              <KpiTile label="여유 있게(10편 중 9편)" value={leaveAt(sched + p90)} unit="출발" tone="warn" />
            </div>
          </>
        ) : <p className="mt-3 text-ink-2">도착 기록이 적은 노선이라 예정 시각 기준 {leaveAt(sched)} 출발</p>}
        <Src>한국공항공사 API · {r.flight_date} 착륙 기록 · 항공정보포털 2025.1~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}</Src>
      </Card>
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
