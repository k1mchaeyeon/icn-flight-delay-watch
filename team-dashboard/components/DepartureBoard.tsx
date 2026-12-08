"use client";

// 출발 전 탭 맨 위 = 이 비행기의 하루를 출발 전광판 한 장으로.
// - 같은 기체가 오늘 타는 편이 한 줄씩. 내 편 줄은 분홍으로 켜진다
// - 줄 사이 '↓ N분 넘어옴' = 앞 편 지연이 다음 편으로 넘어간 양(지연 도미노, lib/cascade.ts)
// - 고른 줄 아래로 결론(큰 숫자 · 한 문장 · 이유 · 할 일)이 펼쳐진다. 다른 줄을 누르면 그 편 설명으로 바뀐다
// - 내 편이 펼쳐져 있을 때만 '만약 앞 편이 N분 더 늦으면'을 돌려 볼 수 있다. 판의 예상 시각도 같이 바뀐다
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Leg } from "@/lib/types";
import { AIR_CODE, clock, dur, estTag, hm, mins } from "@/lib/words";
import { MTT_MIN, cascadeOrigin, computeCascade, type CascadeLeg } from "@/lib/cascade";
import { WxChip } from "@/components/WxWarning";

type Ko = (c: string | null) => string;
const COLS = "grid-cols-[54px_74px_minmax(0,1fr)_86px] md:grid-cols-[72px_72px_92px_minmax(0,1fr)_76px_128px]";

function remark(l: Leg, d: number) {
  if (l.dep_status && /결항|취소/.test(l.dep_status)) return { ko: "결항", en: "CANCELLED", cls: "text-red-400" };
  if (l.dep_delay_gate_est_min == null) return { ko: "예정", en: "SCHEDULED", cls: "text-board-2-ink" };
  if (d > 15) return { ko: "지연", en: `DELAYED +${Math.round(d)}`, cls: d > 45 ? "text-red-400" : "text-amber-300" };
  return { ko: "정시", en: "ON TIME", cls: "text-emerald-300" };
}

// 결론 한 문장 아래 이유. 앞 편이 제때(5분 이하) 왔는데 넘어온 지연이 있으면 준비 시간이 짧은 탓
function reasonOf(l: Leg, hasPrev: boolean) {
  const d = l.dep_delay_gate_est_min, pd = l.prev_arr_delay_min ?? 0;
  const carried = (l.carried_delay_min ?? 0) > 0 && ["propagated", "external"].includes(l.delay_origin_type);
  if (d != null && d > 15) {
    if (!carried) return "앞 비행기는 제때 왔어요. 이 편에서 늦어졌어요";
    return pd > 5 ? `앞 비행기(${l.prev_flight})가 ${dur(pd)} 늦게 도착했어요${estTag(l.prev_arr_source)}`
      : `앞 비행기(${l.prev_flight})는 제때 왔지만 준비 시간이 짧아 ${dur(l.carried_delay_min ?? 0)} 밀렸어요`;
  }
  if (hasPrev && l.prev_flight) return `앞 비행기(${l.prev_flight})가 ${pd > 5 ? `${dur(pd)} 늦게` : "제때"} 도착했어요`;
  return "오늘 이 비행기의 첫 비행이에요";
}

export function DepartureBoard({ legs, r, ko, action, day }: { legs: Leg[]; r: Leg; ko: Ko; action?: string; day: string }) {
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
    <section aria-label="이 비행기 오늘 하루 출발 전광판" className="overflow-hidden rounded-[16px] bg-board text-board-ink">
      {/* 판 머리: 왼쪽 큰 LED 제목, 오른쪽 기체·편 수·넘어온 횟수 */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 px-4 pb-3 pt-4 md:px-6">
        <div className="flex items-baseline gap-3">
          <span className="sf text-[34px] leading-none text-white md:text-[48px]">DEPARTURES</span>
          <span className="sf text-[20px] text-board-2-ink md:text-[24px]">출발</span>
        </div>
        <p className="num text-[13px] text-board-2-ink">
          {r.reg_no} · 오늘 {legs.length}편 중 {legs.indexOf(r) + 1}번째 · {hops ? `내 비행기까지 ${hops}번 넘어옴` : "넘어온 지연 없음"}
        </p>
      </div>
      <div className={`grid ${COLS} gap-2 border-y border-white/10 bg-board-2 px-4 py-1.5 text-[12px] font-bold leading-tight md:px-6`}>
        {[["시간", "Time"], ["예상", "Est"], ["편명", "Flight"], ["구간", "Route"], ["준비", "Turn"], ["비고", "Remarks"]].map(([k, e], i) => (
          <span key={e} className={i === 1 || i === 4 ? "hidden md:block" : ""}>{k}<span className="block font-semibold text-board-2-ink">{e}</span></span>
        ))}
      </div>
      {chain.map((c, i) => (!all && i < folded) ? null : <Fragment key={c.leg.flight_no + c.leg.dep_sched_at}>
        {folded > 0 && i === (all ? 0 : folded) && <FoldRow all={all} hidden={chain.slice(0, folded)} toggle={() => setAll((v) => !v)} />}
        <Row key={c.leg.flight_no + c.leg.dep_sched_at} c={c} i={i} r={r} ko={ko} open={open === c.leg.flight_no}
        toggle={() => setOpen((o) => (o === c.leg.flight_no ? "" : c.leg.flight_no))}>
        {c.leg === r && before.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-[15px] text-board-2-ink">
            <span>만약</span>
            <select aria-label="가정할 편" value={what} onChange={(e) => setPick(e.target.value)}
              className="flap h-11 rounded-[4px] border border-white/30 bg-board px-3 text-[15px] text-white md:h-9">
              {before.map((l) => <option key={l.flight_no + l.dep_sched_at} value={l.flight_no}>{l.flight_no}</option>)}
            </select>
            <span>편이</span>
            <input type="range" min={0} max={90} step={5} value={extra} onChange={(e) => setExtra(+e.target.value)} aria-label="더 늦어지는 시간(분)" className="h-11 w-32 accent-[var(--accent)] md:h-auto" />
            <span className="num w-24 text-board-ink">{extra}분 더 늦으면</span>
            {extra > 0 && <span className="font-bold text-board-ink">→ 내 비행기 {moved > 0 ? <span className="text-red-400">{dur(moved)} 더 늦어요</span> : <span className="text-emerald-300">그대로예요</span>}</span>}
          </div>
        )}
        {c.leg === r && action && <p className="btn mt-5 inline-flex min-h-11 items-center bg-accent px-6 py-2 text-accent-ink">{action}</p>}
      </Row></Fragment>)}
      <p className="num px-4 py-3 text-[12px] text-board-2-ink md:px-6">한국공항공사 API · {day.slice(0, 4)}-{day.slice(4, 6)}-{day.slice(6, 8)} · {r.reg_no} · 줄을 누르면 그 편 설명</p>
    </section>
  );
}

function Row({ c, i, r, ko, open, toggle, children }: { c: CascadeLeg; i: number; r: Leg; ko: Ko; open: boolean; toggle: () => void; children?: ReactNode }) {
  const l = c.leg, me = l === r, d = c.depDelayMin, rm = remark(l, d);
  const est = l.dep_delay_gate_est_min == null && !c.changed ? null : clock((mins(l.dep_sched_at) ?? 0) + Math.max(0, d));
  const code = AIR_CODE[l.airline_name] ?? l.flight_no.slice(0, 2);
  const tight = c.availMin != null && c.availMin < MTT_MIN;
  const lit = d > 45 ? "text-red-400" : d > 15 ? "text-amber-300" : "text-emerald-300";
  return (
    <Fragment>
      {/* 앞 편에서 넘어온 지연: 줄 사이에 작게 */}
      {i > 0 && c.carriedMin > 0 && (
        <div className="flex items-center gap-2 px-4 text-[12px] font-bold text-board-accent md:px-6">
          <span aria-hidden="true">↓</span>{Math.round(c.carriedMin)}분 넘어옴
        </div>
      )}
      <button type="button" onClick={toggle} aria-expanded={open}
        className={`grid w-full ${COLS} items-center gap-2 px-4 py-2.5 text-left text-[14px] font-bold md:px-6 ${me ? "bg-[color-mix(in_srgb,var(--accent)_16%,var(--board))] shadow-[inset_4px_0_0_var(--accent)]" : i % 2 ? "bg-board-2" : ""} hover:bg-[color-mix(in_srgb,var(--accent)_10%,var(--board))]`}>
        <span className="flap text-[18px] text-white md:text-[20px]">{hm(l.dep_sched_at)}</span>
        <span className={`flap hidden text-[18px] md:block md:text-[20px] ${est && d > 15 ? lit : c.changed ? "text-board-accent" : "text-transparent"}`}>{est && (d > 15 || c.changed) ? est : "--:--"}</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="hidden h-[18px] w-7 shrink-0 items-center justify-center rounded-[2px] bg-white/15 text-[11px] font-black md:flex">{code}</span>
          <span className="flap text-[16px] text-white">{l.flight_no}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{ko(l.dep_airport)} → {ko(l.arr_airport)}</span>
          {me && <span className="hidden flex-none rounded-full bg-accent px-2 py-0.5 text-[11px] text-accent-ink md:inline">내 비행기</span>}
          <WxChip leg={l} ko={ko} />
        </span>
        <span className={`num hidden md:block ${tight ? "text-amber-300" : "text-board-2-ink"}`}>{c.availMin == null ? "—" : `${Math.round(c.availMin)}분`}</span>
        <span className={`flex min-w-0 items-center justify-between gap-1 leading-tight ${rm.cls}`}>
          <span className="min-w-0"><span className="block truncate">{rm.ko}</span><span className="flap block truncate text-[11px] opacity-90">{rm.en}</span></span>
          <span aria-hidden="true" className={`flex-none text-board-2-ink transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
        </span>
      </button>
      {open && (
        <div className={`border-y border-white/10 px-4 py-5 md:px-6 md:py-6 ${me ? "bg-[color-mix(in_srgb,var(--accent)_14%,#111)]" : "bg-[#111]"}`}>
          <p className="text-[13px] font-bold text-board-2-ink">{l.flight_no} · {hm(l.dep_sched_at)} 출발 예정{me ? "" : " · 내 비행기 아님"}</p>
          <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
            {l.dep_delay_gate_est_min != null && d > 15 && <span className={`sf num text-[56px] leading-none md:text-[76px] ${lit}`}>{Math.round(d)}<small className="ml-1 font-sans text-2xl font-bold">분</small></span>}
            <span className="sf pb-1 text-[28px] leading-tight text-white md:text-[36px]">
              {l.dep_delay_gate_est_min == null ? "출발 기록이 없어요" : d > 15 ? "늦게 떠요" : "제때 떠요"}
            </span>
          </div>
          <p className="mt-2 text-[17px] text-board-2-ink">{reasonOf(l, i > 0)}</p>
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
  return (
    <button type="button" onClick={toggle} aria-expanded={all}
      className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-white/10 px-4 py-2 text-left text-[14px] font-bold text-board-2-ink hover:bg-white/5 md:px-6">
      <span className="min-w-0 truncate">
        {all ? "앞 편 접기" : <>앞 편 {hidden.length}편 · <span className="num text-white">{hm(first.dep_sched_at)} {first.flight_no}</span>부터 · {late ? <span className="text-amber-300">지연 {late}편</span> : "모두 제때"}</>}
      </span>
      <span aria-hidden="true" className={`flex-none transition-transform ${all ? "rotate-180" : ""}`}>▾</span>
    </button>
  );
}
