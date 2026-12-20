"use client";

// 출발 전 탭 맨 위 = 이 비행기의 하루를 출발 전광판 한 장으로.
// - 같은 기체가 오늘 타는 편이 한 줄씩. 내 편 줄은 분홍으로 켜진다
// - 줄 사이 '↓ N분 넘어옴' = 앞 편 지연이 다음 편으로 넘어간 양(지연 도미노, lib/cascade.ts)
// - 고른 줄 아래로 결론(큰 숫자 · 한 문장 · 이유 · 할 일)이 펼쳐진다. 다른 줄을 누르면 그 편 설명으로 바뀐다
// - 내 편이 펼쳐져 있을 때만 '만약 앞 편이 N분 더 늦으면'을 돌려 볼 수 있다. 판의 예상 시각도 같이 바뀐다
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Leg } from "@/lib/types";
import { AIR_CODE, clock, dur, hm, mins } from "@/lib/words";
import { airlineName } from "@/lib/airlineMerge";
import { prevReason } from "@/lib/prevLeg";
import { kstLegTime } from "@/lib/liveTimes";
import { MTT_MIN, TAXI_IN_MIN, cascadeOrigin, computeCascade, type CascadeLeg } from "@/lib/cascade";
import { WxChip } from "@/components/WxWarning";

type Ko = (c: string | null) => string;
// 준비 칸 설명(마우스 올리면 title, 펼친 내 편에는 문장으로)
// 12/11: 앞 편이 출발 예정보다 늦게 들어오면 준비 시간이 음수(-29분)로 떠서 뜻을 알 수 없었음 → '모자람' + 몇 분 늦게 오는지
export const turnTip = (m: number | null) => m == null ? "직전 운항 기록이 없어 준비 시간을 몰라요"
  : m < 0 ? `앞 편이 내 편 출발 예정보다 ${Math.round(-m)}분 늦게 들어올 것 같아요(도착 예상 + 게이트까지 ${TAXI_IN_MIN}분). 준비 ${MTT_MIN}분을 더하면 그만큼 늦게 떠요`
  : m < MTT_MIN ? `준비 시간 ${Math.round(m)}분: 짧아서 앞 편이 늦으면 같이 늦어요`
  : `준비 시간 ${Math.round(m)}분: 넉넉해요`;
const COLS = "grid-cols-[54px_74px_minmax(0,1fr)_86px] md:grid-cols-[72px_72px_92px_minmax(0,1fr)_76px_128px]";

function remark(l: Leg, d: number) {
  if (l.dep_status && /결항|취소/.test(l.dep_status)) return { ko: "결항", en: "CANCELLED", cls: "text-bad" };
  if (l.dep_delay_gate_est_min == null) return { ko: "예정", en: "SCHEDULED", cls: "text-board-2-ink" };
  if (d > 15) return { ko: "지연", en: `DELAYED +${Math.round(d)}`, cls: d > 45 ? "text-bad" : "text-warn" };
  return { ko: "정시", en: "ON TIME", cls: "text-ok" };
}

export function DepartureBoard({ legs, r, ko, action, day, className = "" }: { legs: Leg[]; r: Leg; ko: Ko; action?: string; day: string; className?: string }) {
  const [open, setOpen] = useState(r.flight_no);
  const [pick, setPick] = useState(""), [extra, setExtra] = useState(0);
  // 바로 앞 편보다 더 앞 편들은 한 줄로 접어 둔다(이유 문장이 가리키는 바로 앞 편은 남김)
  const [all, setAll] = useState(false);
  useEffect(() => { setOpen(r.flight_no); setPick(""); setExtra(0); setAll(false); }, [r]);
  const idx = legs.indexOf(r), folded = Math.max(0, idx - 1);
  const before = legs.slice(0, legs.indexOf(r) + 1);
  const what = before.some((l) => l.flight_no === pick) ? pick : before[0]?.flight_no ?? "";
  const base = useMemo(() => computeCascade(legs), [legs]);
  const chain = useMemo(() => computeCascade(legs, extra && what ? { [what]: extra } : {}), [legs, what, extra]);
  const mine = chain.find((c) => c.leg === r), mineBase = base.find((c) => c.leg === r);
  const moved = mine && mineBase ? Math.round(mine.depDelayMin - mineBase.depDelayMin) : 0;
  const hops = cascadeOrigin(base, r.flight_no)?.hops ?? 0;

  return (
    <section aria-label="이 비행기 오늘 하루 출발 전광판" className={`lift overflow-hidden rounded-[16px] bg-board text-board-ink ${className}`}>
      {/* 판 머리: 제목 + 기체·편 수·넘어온 횟수(작게) */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 px-4 pb-3 pt-4 md:px-6">
        <h2 className="sf text-sub">이 비행기 오늘 일정</h2>
        <p className="num text-cap text-board-2-ink">
          {r.reg_no} · 오늘 {legs.length}편 중 {legs.indexOf(r) + 1}번째 · {hops ? `내 비행기까지 ${hops}번 넘어옴` : idx > 0 && mineBase?.availMin == null ? "앞 편 도착 기록 없음" : "넘어온 지연 없음"}
        </p>
      </div>
      <div className={`grid ${COLS} gap-2 border-y border-line bg-board-2 px-4 py-2 text-small font-semibold leading-tight text-board-2-ink md:px-6`}>
        {[["시간", "Time"], ["예상", "Est"], ["편명", "Flight"], ["구간", "Route"], ["준비", "Turn"], ["비고", "Remarks"]].map(([k, e], i) => (
          <span key={e} className={i === 1 || i === 4 ? "hidden md:block" : ""}>{k}</span>
        ))}
      </div>
      {chain.map((c, i) => (!all && i < folded) ? null : <Fragment key={c.leg.flight_no + c.leg.dep_sched_at}>
        {folded > 0 && i === (all ? 0 : folded) && <FoldRow all={all} hidden={chain.slice(0, folded)} toggle={() => setAll((v) => !v)} />}
        <Row key={c.leg.flight_no + c.leg.dep_sched_at} c={c} i={i} r={r} ko={ko} open={open === c.leg.flight_no}
        prev={i > 0 ? chain[i - 1].leg : null} toggle={() => setOpen((o) => (o === c.leg.flight_no ? "" : c.leg.flight_no))}>
        {c.leg === r && before.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-body text-board-2-ink">
            <span>만약</span>
            <select aria-label="가정할 편" value={what} onChange={(e) => setPick(e.target.value)}
              className="flap h-11 rounded-[4px] border border-line-strong bg-surface px-3 text-body text-board-ink md:h-9">
              {before.map((l) => <option key={l.flight_no + l.dep_sched_at} value={l.flight_no}>{l.flight_no}</option>)}
            </select>
            <span>편이</span>
            <input type="range" min={0} max={90} step={5} value={extra} onChange={(e) => setExtra(+e.target.value)} aria-label="더 늦어지는 시간(분)" className="h-11 w-32 accent-[var(--accent)] md:h-auto" />
            <span className="num w-24 text-board-ink">{extra}분 더 늦으면</span>
            {extra > 0 && <span className="font-bold text-board-ink">→ 내 비행기 {moved > 0 ? <span className="text-bad">{dur(moved)} 더 늦어요</span> : <span className="text-ok">그대로예요</span>}</span>}
          </div>
        )}
        {c.leg === r && action && <p className="btn mt-5 inline-flex min-h-11 items-center bg-accent px-6 py-2 text-accent-ink">{action}</p>}
      </Row></Fragment>)}
      <p className="num px-4 py-3 text-cap text-board-2-ink md:px-6">한국공항공사 API · {day.slice(0, 4)}-{day.slice(4, 6)}-{day.slice(6, 8)} · {r.reg_no} · 줄을 누르면 그 편 설명</p>
    </section>
  );
}

function Row({ c, i, r, ko, open, toggle, prev, children }: { c: CascadeLeg; i: number; r: Leg; ko: Ko; open: boolean; toggle: () => void; prev: Leg | null; children?: ReactNode }) {
  const l = c.leg, me = l === r;
  // 출발 기록이 아직 없는데 앞 편이 늦게 와서 넘어올 지연이 보이면 그걸 예상 지연으로 쓴다(12/11 XU2592: '출발 기록이 없어요 · 예정'으로 보였음)
  const guess = l.dep_delay_gate_est_min == null && !l.dep_actual_at && !c.changed && c.carriedMin > 0;
  const d = guess ? c.carriedMin : c.depDelayMin;
  // 아래 카드의 '늦게/제때 뜰 것 같아요'와 같은 15분 기준
  const rm = guess ? { ko: d > 15 ? "지연 예상" : "정시 예상", en: `EXPECTED +${Math.round(d)}`, cls: d > 45 ? "text-bad" : d > 15 ? "text-warn" : "text-ok" } : remark(l, d);
  const est = l.dep_delay_gate_est_min == null && !c.changed && !guess ? null : clock((mins(l.dep_sched_at) ?? 0) + Math.max(0, d));
  // 앞 편이 아직 안 왔으면 도착 예상 시각(준비 시간 계산에 쓴 값)
  const prevEta = prev && !prev.arr_actual_at && !l.dep_actual_at && c.availMin != null ? clock((mins(l.dep_sched_at) ?? 0) - c.availMin - TAXI_IN_MIN) : null;
  const code = AIR_CODE[airlineName(l.airline_name)] ?? l.flight_no.slice(0, 2);
  const tight = c.availMin != null && c.availMin < MTT_MIN;
  const lit = d > 45 ? "text-bad" : d > 15 ? "text-warn" : "text-ok";
  const big = (l.dep_delay_gate_est_min != null || guess) && d > 15;
  return (
    <Fragment>
      {/* 앞 편에서 넘어온 지연: 줄 사이에 작게 */}
      {i > 0 && c.carriedMin > 0 && (
        <div className="flex items-center gap-2 px-4 text-small font-bold text-board-accent md:px-6">
          <span aria-hidden="true">↓</span>{Math.round(c.carriedMin)}분 넘어옴
        </div>
      )}
      <button type="button" onClick={toggle} aria-expanded={open}
        className={`grid w-full ${COLS} items-center gap-2 px-4 py-2.5 text-left text-small font-bold md:px-6 ${me ? "bg-[color-mix(in_srgb,var(--accent)_16%,var(--board))] shadow-[inset_4px_0_0_var(--accent)]" : i % 2 ? "bg-board-2" : ""} hover:bg-[color-mix(in_srgb,var(--accent)_10%,var(--board))]`}>
        <span className="flap text-sub text-board-ink">{hm(l.dep_sched_at)}</span>
        {/* 예상(출발 기록이 있으면 실제 출발): 정시도 시각을 보여 준다(12/11: 정시 편은 칸이 비어 데이터가 없는 것처럼 보임) */}
        <span className={`flap hidden text-sub md:block  ${!est ? "text-board-2-ink/40" : d > 15 ? lit : c.changed ? "text-board-accent" : "text-board-2-ink"}`}>{est ?? "--:--"}</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="hidden h-[18px] w-7 shrink-0 items-center justify-center rounded-[2px] bg-board-ink/10 text-small font-black md:flex">{code}</span>
          <span className="flap text-body text-board-ink">{l.flight_no}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{ko(l.dep_airport)} → {ko(l.arr_airport)}</span>
          {me && <span className="hidden flex-none rounded-full bg-accent px-2 py-0.5 text-small text-accent-ink md:inline">내 비행기</span>}
          <WxChip leg={l} ko={ko} />
        </span>
        <span className={`group/turn relative hidden items-center gap-1 md:flex ${tight ? "text-warn" : "text-board-2-ink"}`}>
          <span className="num">{c.availMin == null ? "—" : c.availMin < 0 ? "모자람" : `${Math.round(c.availMin)}분`}</span>
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" className="flex-none opacity-70"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.4" /><rect x="7.25" y="7" width="1.5" height="4.6" rx=".75" fill="currentColor" /><circle cx="8" cy="4.9" r=".95" fill="currentColor" /></svg>
          <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 hidden w-60 rounded-[6px] bg-surface px-3 py-2 text-left text-small font-normal normal-case leading-5 tracking-normal text-ink-2 shadow-lg group-hover/turn:block">{turnTip(c.availMin)}</span>
        </span>
        <span className={`flex min-w-0 items-center justify-between gap-1 leading-tight ${rm.cls}`}>
          <span className="min-w-0"><span className="block truncate">{rm.ko}</span></span>
          <span aria-hidden="true" className={`flex-none text-board-2-ink transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
        </span>
      </button>
      {open && (
        <div className={`border-y border-line px-4 py-5 md:px-6 md:py-6 ${me ? "bg-accent-soft" : "bg-surface"}`}>
          <p className="text-small font-bold text-board-2-ink">{l.flight_no} · {hm(l.dep_sched_at)} 출발 예정{me ? "" : " · 내 비행기 아님"}</p>
          {/* 12/11 멘토링: 큰 "24분" 옆에 "도착했어요"가 붙으면 "24분 늦게 도착"으로 읽혀서,
              출발·도착한 편은 상태를 윗줄에 따로 두고 숫자에 "늦게 출발"을 붙인다 */}
          {l.dep_actual_at && <p className="sf mt-2 text-title leading-tight text-board-ink">{l.arr_actual_at ? "도착했어요" : "이미 출발했어요"}</p>}
          <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
            {big && <span className={`sf num text-display leading-none  ${lit}`}>{Math.round(d)}<small className="ml-1 font-sans text-title font-bold">분{l.dep_actual_at ? " 늦게 출발" : ""}</small></span>}
            {!l.dep_actual_at && <span className="sf pb-1 text-title leading-tight text-board-ink">
              {guess ? (d > 15 ? "늦게 뜰 것 같아요" : "제때 뜰 것 같아요") : l.dep_delay_gate_est_min == null ? "출발 기록이 없어요" : d > 15 ? "늦게 떠요" : "제때 떠요"}
            </span>}
            {l.dep_actual_at && <span className="num pb-1.5 text-sub font-bold text-board-2-ink">{hm(l.dep_actual_at)} 이륙{l.arr_actual_at ? ` · ${hm(l.arr_actual_at)} ${ko(l.arr_airport)} 착륙` : ""}{big ? "" : d > 15 ? ` · ${Math.round(d)}분 늦게 출발` : l.dep_delay_gate_est_min == null ? "" : " · 제때 출발"}</span>}
          </div>
          <p className="mt-2 text-sub text-board-2-ink">{prevEta && prev ? `직전 운항(${prev.flight_no})이 아직 안 왔어요 · ${prevEta}쯤 도착 예상` : prevReason(l, prev, kstLegTime(new Date().toISOString()).slice(0, 16))}</p>
          {prev && <p className="mt-1 text-body text-board-2-ink">앞 편 {prev.flight_no} {ko(prev.dep_airport)} → {ko(prev.arr_airport)} 마치고 출발</p>}
          {prev && <p className={`mt-1 text-body ${tight ? "text-warn" : "text-board-2-ink"}`}>{turnTip(c.availMin)}</p>}
          {children}
        </div>
      )}
    </Fragment>
  );
}

/** 접힌 앞 편 한 줄: 몇 편 · 첫 편 · 그중 지연 편 수. 누르면 펼치고, 펼친 뒤엔 맨 위에서 다시 접는다 */
function FoldRow({ all, hidden, toggle }: { all: boolean; hidden: CascadeLeg[]; toggle: () => void }) {
  const first = hidden[0].leg;
  const late = hidden.filter((c) => c.leg.dep_delay_gate_est_min != null && c.depDelayMin > 15).length;
  const waiting = hidden.filter((c) => c.leg.dep_delay_gate_est_min == null).length;
  return (
    <button type="button" onClick={toggle} aria-expanded={all}
      className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-line px-4 py-2 text-left text-small font-bold text-board-2-ink hover:bg-board-2 md:px-6">
      <span className="min-w-0 truncate">
        {all ? "먼저 다녀온 편 접기" : <>먼저 다녀온 {hidden.length}편 · <span className="num text-board-ink">{hm(first.dep_sched_at)} {first.flight_no}</span>부터 · {late ? <span className="text-warn">지연 {late}편</span> : waiting === hidden.length ? "출발 기록 없음" : waiting ? `지연 없음 · 기록 없는 편 ${waiting}` : "모두 제때"}</>}
      </span>
      <span aria-hidden="true" className={`flex-none transition-transform ${all ? "rotate-180" : ""}`}>▾</span>
    </button>
  );
}
