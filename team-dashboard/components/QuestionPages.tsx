"use client";

// 질문별 분석 페이지: 한 질문 = 한 페이지. 큰 숫자 하나 + 답 한 문장 → 그래프 2개.
// 차트는 QuickSight 기본 차트(막대·열지도)로 옮길 수 있는 형태만 쓴다. 강조는 막대·칸 하나만.
// 카드 오른쪽 작은 글씨 = X·Y축, 그래프 아래 옅은 한 줄 = 출처(원천·기간·기준·n).
import { useState, type ReactNode } from "react";
import type { Airports, Questions } from "@/lib/types";
import { Button, Card, Hero, InfoTip, Src } from "@/components/ui";
import { BarChart } from "@/components/charts";

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const BANDS = ["~08시", "09~11시", "12~14시", "15~17시", "18시~"];
const SMALL = 20; // 이보다 적으면 "적음"
const md = (s: string) => `${+s.slice(4, 6)}/${+s.slice(6)}`;
const isoD = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;
// 분석 기간: /api/questions 면 RDS 회전 스냅샷 중 출발 기록이 다 찬 날 전체(매일 갱신), 아니면 저장본 기간
const periodLabel = (q: Questions) => `분석 기간 ${isoD(q.period.from)} ~ ${isoD(q.period.to)}${q.source === "rds" ? "" : " (저장본)"}`;
const KAC = (q: Questions) => `${periodLabel(q)} · 한국공항공사 API · 국내선 ${q.flights.toLocaleString()}편 · 15분 초과 지연`;
// 페이지 맨 위 설명: 작은 그림 + 한 줄, 긴 설명은 '자세히'를 눌러야 보임(팀원 피드백 12/10: 글이 너무 많다)
function Explain({ fig, line, children }: { fig: ReactNode; line: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-3xl flex-col gap-2">
      {fig}
      <p className="text-body text-ink-2">{line}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="ml-2 text-small text-ink-3 underline underline-offset-4 hover:text-ink">{open ? "접기" : "자세히"}</button>
      </p>
      {open && <p className="text-body leading-relaxed text-ink-3">{children}</p>}
    </div>
  );
}

// 공항(또는 편) 칸을 화살표로 잇는 작은 그림. tone: bad = 늦음(빨강), late = 따라 늦음(주황), ok = 제때
type Node = { top: string; sub?: string; tone: "bad" | "late" | "ok" | "me" };
function Flow({ nodes, caption }: { nodes: Node[]; caption?: string }) {
  const col = { bad: "border-bad bg-bad/10 text-bad", late: "border-warn bg-warn/10 text-warn", ok: "border-ok bg-ok/10 text-ok", me: "border-accent bg-accent-soft text-accent" } as const;
  return (
    <figure className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {nodes.map((n, i) => (
          <span key={i} className="flex items-center gap-1.5">
            {i > 0 && <svg viewBox="0 0 24 12" width="22" height="11" aria-hidden="true" className="text-ink-3"><path d="M1 6h19m-5-4 5 4-5 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            <span className={`flex flex-col items-center rounded-[8px] border-2 px-2.5 py-1 leading-tight ${col[n.tone]}`}>
              <b className="text-small">{n.top}</b>{n.sub && <span className="num text-small">{n.sub}</span>}
            </span>
          </span>
        ))}
      </div>
      {caption && <figcaption className="text-small text-ink-3">{caption}</figcaption>}
    </figure>
  );
}
const XY = ({ x, y, m }: { x: string; y: string; m?: string }) => <InfoTip><b className="font-medium text-ink">X</b> {x}<br /><b className="font-medium text-ink">Y</b> {y}{m && <><br />{m}</>}</InfoTip>;

/** 열지도(QuickSight Heat map): 가장 큰 칸만 진하게, 나머지는 옅게 */
function Heatmap({ rows, cols, cell, fmt, rowLabel }: {
  rows: string[]; cols: string[]; cell: (r: string, c: string) => { v: number | null; tip: string };
  fmt: (v: number) => string; rowLabel?: (r: string) => string;
}) {
  const vals = rows.flatMap((r) => cols.map((c) => cell(r, c).v)).filter((v): v is number => v != null);
  const max = Math.max(1e-9, ...vals);
  return (
    <div className="overflow-x-auto">
      <table className="num w-full border-separate border-spacing-[3px] text-small">
        <thead>
          <tr>
            <th />
            {cols.map((c) => <th key={c} className="whitespace-nowrap px-1 pb-1 text-center font-normal text-ink-3">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th className="whitespace-nowrap pr-2 text-right font-normal text-ink-2">{rowLabel ? rowLabel(r) : r}</th>
              {cols.map((c) => {
                const { v, tip } = cell(r, c);
                const top = v === max;
                const a = v == null ? 0 : top ? 100 : Math.round(6 + 34 * (v / max));
                return (
                  <td key={c} title={tip} className={`h-8 min-w-10 rounded-[4px] text-center ${top ? "font-semibold" : ""}`}
                    style={{ background: v == null ? "var(--subtle)" : `color-mix(in srgb, var(--bad) ${a}%, var(--surface))`, color: top ? "#fff" : "var(--ink-2)" }}>
                    {v == null ? <span className="text-ink-3">·</span> : fmt(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- 연쇄 지연은 어디서 끊기나 ---------- */
export function ChainBreakPage({ q }: { q: Questions }) {
  const s = q.c_slack, starts = q.c_len.reduce((a, b) => a + b.n, 0);
  const best = s[s.length - 1];
  const follow = 100 - pct(s[0].ontime, s[0].n);
  return (
    <div className="flex flex-col gap-4">
      <Explain fig={<Flow caption="비행기 1대가 이어서 나는 편" nodes={[{ top: "김포 → 제주", sub: "30분 늦음", tone: "bad" }, { top: "제주 → 김포", sub: "30분 늦음", tone: "late" }, { top: "김포 → 김해", sub: "35분 늦음", tone: "late" }]} />}
        line={<>앞 편이 늦으면 같은 비행기의 <b className="text-ink">다음 편도 이어서 늦어요</b></>}>
        비행기 한 대가 하루에 여러 번 오가요. 내려서 다시 뜨기까지 준비 시간이 짧으면 늦음이 그대로 넘어가고, 길면 중간에 끊겨요. 그림의 분은 예시예요.</Explain>
      <Hero q="준비 시간 40분 미만일 때 따라 늦는 비율" value={`${follow}`} unit="%" tone="bad">
        {follow >= 90 ? "준비 시간 40분 미만이면 거의 다 따라 늦어요" : `준비 시간 40분 미만이면 10대 중 ${Math.round(follow / 10)}대가 따라 늦어요`}
      </Hero>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="준비 시간별 제때 뜬 비율" right={<XY x="계획 준비 시간(직전 운항 도착 예정~이 편 출발 예정)" y="직전 운항이 15분 넘게 늦었는데도 제때 뜬 비율 = 연쇄 지연이 끊긴 비율" m={`보통 준비 시간 ${q.turn_median}분 · n = 직전 운항이 늦게 온 편수`} />}>
          <BarChart showValues max={100}
            bars={s.map((x) => ({ key: x.bucket, label: x.bucket, sub: `n=${x.n}`, value: pct(x.ontime, x.n), tone: x === best ? "ok" : undefined, tip: `${x.bucket} · 직전 운항이 늦은 ${x.n}편 중 ${x.ontime}편 제때 출발` }))} />
          <Src>{KAC(q)} · 직전 운항 지연 {s.reduce((a, b) => a + b.n, 0)}편</Src>
        </Card>
        <Card title="지연이 이어진 편 수" right={<XY x="같은 기체에서 직전 운항 지연을 넘겨받아 늦은 편이 이어진 수" y="그날 처음 늦은 비행기 수" />}>
          <BarChart showValues unit="편"
            bars={q.c_len.map((x) => ({ key: x.hops, label: x.hops === 0 ? "안 넘김" : x.hops === 3 ? "3편 이상" : `${x.hops}편`, sub: `${pct(x.n, starts)}%`, value: x.n, tone: x.hops === 0 ? "ok" : undefined, tip: `${x.n}편` }))} />
          <Src>{KAC(q)} · 처음 늦은 {starts}편</Src>
        </Card>
      </div>
    </div>
  );
}

/* ---------- 앞 비행기 탓인가 ---------- */
export function BlamePage({ q, AP }: { q: Questions; AP: Airports | null }) {
  const ko = (c: string) => AP?.[c]?.ko ?? c;
  const prop = q.a_band.reduce((a, b) => a + b.prop, 0);
  const am = q.a_band.slice(0, 2).reduce((a, b) => [a[0] + b.prop, a[1] + b.n], [0, 0]);
  const pm = q.a_band.slice(3).reduce((a, b) => [a[0] + b.prop, a[1] + b.n], [0, 0]);
  const topBand = q.a_band.reduce((m, x) => (pct(x.prop, x.n) > pct(m.prop, m.n) ? x : m));
  const aps = q.a_airport.slice(0, 8);
  const topAp = aps[0];
  return (
    <div className="flex flex-col gap-4">
      <Explain fig={<Flow caption="같은 비행기" nodes={[{ top: "제주 → 김포", sub: "KE1208 · 직전 운항", tone: "bad" }, { top: "김포 → 제주", sub: "KE1157 · 내 비행기", tone: "me" }]} />}
        line={<><b className="text-ink">직전 운항</b> = 내 비행기가 바로 전에 다녀오는 편</>}>
        김포 → 제주 KE1157을 탈 비행기는 먼저 제주 → 김포 KE1208을 마치고 와요. 직전 운항이 늦게 오면 내 편도 늦게 떠요. 같은 목적지로 가는 다른 비행기가 늦는 건 상관없어요.</Explain>
      <Hero q="늦은 비행기 중 직전 운항 탓" value={`${pct(prop, q.late)}`} unit="%" tone="bad">
        늦은 비행기 10대 중 {Math.round((10 * prop) / q.late)}대는 직전 운항 때문이에요
      </Hero>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="시간대별 직전 운항 탓" right={<XY x="예정 출발 시간대" y="15분 넘게 늦은 편 중 직전 운항 지연을 넘겨받은 비율" m={`오전 ${pct(am[0], am[1])}% → 오후 3시 이후 ${pct(pm[0], pm[1])}% · 첫 편·직전 운항 기록 없음 제외`} />}>
          <BarChart showValues max={100}
            bars={q.a_band.map((x) => ({ key: x.band, label: x.band, sub: `n=${x.n}${x.n < SMALL ? " 적음" : ""}`, value: pct(x.prop, x.n), tone: x === topBand ? "bad" : undefined, tip: `${x.band} · 늦은 ${x.n}편 중 ${x.prop}편이 직전 운항 탓` }))} />
          <Src>{KAC(q)} · 늦은 {q.late}편</Src>
        </Card>
        <Card title="공항별 직전 운항 탓" right={<XY x="출발 공항(늦은 편 많은 순 8곳)" y="15분 넘게 늦은 편 중 직전 운항 탓 비율" m={`n ${SMALL}편 미만은 표본이 적어 비율 단정 어려움`} />}>
          <BarChart showValues max={100}
            bars={aps.map((x) => ({ key: x.ap, label: ko(x.ap), sub: `n=${x.n}${x.n < SMALL ? " 적음" : ""}`, value: pct(x.prop, x.n), tone: x === topAp ? "bad" : undefined, tip: `${ko(x.ap)} · 늦은 ${x.n}편 중 ${x.prop}편이 직전 운항 탓` }))} />
          <Src>{KAC(q)} · 늦은 {q.late}편</Src>
        </Card>
      </div>
    </div>
  );
}

/* ---------- 어디서 시작되나 ---------- */
export function OriginPage({ q, AP }: { q: Questions; AP: Airports | null }) {
  const ko = (c: string) => AP?.[c]?.ko ?? c;
  const starts = q.b_cells.reduce((a, b) => a + b.n, 0);
  const byAp = new Map<string, number>();
  q.b_cells.forEach((c) => byAp.set(c.ap, (byAp.get(c.ap) ?? 0) + c.n));
  const apRows = [...byAp.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a);
  const top = [...q.b_cells].sort((a, b) => b.n - a.n)[0];
  const cg = (byAp.get("CJU") ?? 0) + (byAp.get("GMP") ?? 0);
  const vol = new Map<string, number>();
  q.od.forEach((r) => { vol.set(r.dep, (vol.get(r.dep) ?? 0) + r.flights); vol.set(r.arr, (vol.get(r.arr) ?? 0) + r.flights); });
  const aps = [...vol.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a);
  const od = new Map(q.od.map((r) => [`${r.dep}|${r.arr}`, r]));
  const p = q.od_period;
  // flip: 행·열을 바꿔 도착 공항 기준으로 본다(예: 대구 행에서 인천→대구, 인천 행에서 대구→인천)
  const [flip, setFlip] = useState(false);
  const rate = (d: string, a: string) => { const x = od.get(`${d}|${a}`); return x && x.base >= 300 ? Math.round((100 * x.late) / x.base) : null; };
  const odCell = (r: string, c: string) => {
    const [d, a] = flip ? [c, r] : [r, c];
    const x = od.get(`${d}|${a}`);
    const back = rate(a, d);
    const rev = ` · 반대(${a} → ${d}) ${back == null ? "노선 없음 또는 300편 미만" : `${back}%`}`;
    if (!x) return { v: null, tip: `${d} → ${a} · 노선 없음${rev}` };
    if (x.base < 300) return { v: null, tip: `${d} → ${a} · ${x.base}편(적음)${rev}` };
    return { v: (100 * x.late) / x.base, tip: `${d} → ${a} · ${x.base.toLocaleString()}편 중 ${Math.round((100 * x.late) / x.base)}% 지연${rev}` };
  };
  return (
    <div className="flex flex-col gap-4">
      <Explain fig={<Flow caption="빨간 칸이 출발점" nodes={[{ top: "제주", sub: "09:00 30분 늦음", tone: "bad" }, { top: "김포", sub: "11:00 늦음", tone: "late" }, { top: "김해", sub: "14:00 늦음", tone: "late" }]} />}
        line={<>아침 제주에서 늦게 뜬 비행기가 그날 김포·김해 편까지 늦게 만들었다면 <b className="text-ink">출발점은 제주</b>예요</>}>
        직전 운항은 제때 왔는데 그 공항에서 늦게 뜬 편을 &lsquo;출발점&rsquo;으로 셌어요. 여기서 시작된 늦음이 같은 비행기의 다음 편들로 이어져요. 그림의 시각은 이해를 돕는 예시예요.</Explain>
      <Hero q="연쇄 지연 출발점 중 제주·김포" value={`${pct(cg, starts)}`} unit="%" tone="bad">
        {pct(cg, starts) >= 50 ? "연쇄 지연은 주로 제주·김포에서 시작돼요" : `연쇄 지연은 ${ko(apRows[0])}에서 가장 많이 시작돼요`}
      </Hero>
      <Card title="출발점: 공항 × 시간대" right={<XY x="예정 출발 시간대" y="출발 공항" m={`칸 = 직전 운항은 제때 왔는데 이 공항에서 늦게 뜬 편수(출발점) · 가장 많은 칸 ${ko(top.ap)} ${top.band}`} />}>
        <Heatmap rows={apRows} cols={BANDS} rowLabel={ko} fmt={(v) => `${v}`}
          cell={(r, c) => { const x = q.b_cells.find((y) => y.ap === r && y.band === c); return { v: x ? x.n : null, tip: `${ko(r)} ${c} · ${x?.n ?? 0}편` }; }} />
        <Src>{KAC(q)} · 출발점 {starts}편</Src>
      </Card>
      <Card title={flip ? "노선별 지연률: 도착 × 출발" : "노선별 지연률: 출발 × 도착"}
        right={<>
          <Button active={flip} onClick={() => setFlip((f) => !f)}>⇄ 출발·도착 바꾸기</Button>
          <XY x={flip ? "출발 공항" : "도착 공항"} y={flip ? "도착 공항" : "출발 공항"} m="칸 = 15분 넘게 늦은 비율(%) · 빈칸 = 300편 미만 · 올리면 반대 방향도 보여요" />
        </>}>
        <Heatmap rows={aps} cols={aps} fmt={(v) => `${Math.round(v)}`} cell={odCell} />
        <Src>항공정보포털 · {p.from.slice(0, 4)}.{+p.from.slice(4, 6)}~{p.to.slice(0, 4)}.{+p.to.slice(4, 6)} · 국내선 여객 출발편 · 15분 초과 지연</Src>
      </Card>
    </div>
  );
}
