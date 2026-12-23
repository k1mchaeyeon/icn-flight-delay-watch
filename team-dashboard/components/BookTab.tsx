"use client";

// 예약할 때: 지연 많은 항공사(맨 위) + 시간대 한 줄 → 내 비행기 미리 보기 → 나머지 펼쳐 보여 줌(숫자 요약·시간대·결항·편명·사유·연쇄 지연)
import type { Cause, History, RouteHour } from "@/lib/types";
import { CAUSE, UNKNOWN_CAUSE, hourName, late10, tenOf } from "@/lib/words";
import { useEffect, useState } from "react";
import { asset } from "@/lib/snap";
import { AirlineLogo, Card, InfoTip, KpiTile, Src, type Detail } from "@/components/ui";
import { BarChart, Donut, WX_EMOJI, type WxIcon } from "@/components/charts";
import { BookPreview } from "@/components/BookPreview";
import { AnalysisCard, DelayOriginCard } from "@/components/ServingCards";

export function BookTab({ h, dep, arr, depCode, arrCode, onRoute }: { h: History; dep: string; arr: string; depCode?: string; arrCode?: string; onRoute: (dep: string, arr: string) => void }) {
  const same = <T extends { dep?: string; arr?: string }>(x: T) => x.dep === dep && x.arr === arr;
  const rate = (x: { late: number; base: number }) => x.late / x.base;
  const route = h.routes.find(same);
  const cut = `${h.period.to.slice(0, 6)}01`;
  const active = new Set((h.airline_last ?? []).filter((a) => a.last_day >= cut).map((a) => a.airline));
  const isActive = (name: string) => name !== "" && (!h.airline_last || active.has(name)); // 항공사 이름이 빈 기록은 순위에 안 넣는다

  const hours = h.route_hour.filter(same).filter((x) => x.base >= 200 && x.h >= 6).sort((a, b) => a.h - b.h);
  const best = hours.reduce<RouteHour | null>((m, x) => (!m || rate(x) < rate(m) ? x : m), null);
  const worst = hours.reduce<RouteHour | null>((m, x) => (!m || rate(x) > rate(m) ? x : m), null);
  const airlines = h.route_airline.filter(same).filter((a) => isActive(a.airline) && a.base >= 100).sort((a, b) => rate(b) - rate(a)).slice(0, 3);
  const flights = h.route_flight.filter(same).filter((f) => isActive(f.airline)).sort((a, b) => a.rk - b.rk).slice(0, 3);
  // 사유가 확정된 그룹만 순위·제목에 쓰고, 확인 안 된 편은 분모에 넣어 맨 아래 한 줄로 보인다
  const split = (rows: Cause[]) => {
    const known = rows.filter((c) => CAUSE[c.cause_group]).sort((a, b) => b.late - a.late);
    const unknown = rows.filter((c) => UNKNOWN_CAUSE.has(c.cause_group)).reduce((s, c) => s + c.late, 0);
    return { known, unknown, total: known.reduce((s, c) => s + c.late, 0) + unknown };
  };
  const rc = split(h.route_cause.filter(same)), ac = split(h.cause_all);
  const causes = rc.known, ctot = rc.total;
  const all = ac.known, atot = ac.total;
  const UNK = "__unknown";
  // 도넛 조각: 상위 4개 + 그 밖 + 확인 안 됨(옅게)
  const toParts = (rows: Cause[], unknown: number) => {
    const top = rows.slice(0, 4), rest = rows.slice(4).reduce((s, c) => s + c.late, 0);
    return [
      ...top.map((c) => ({ key: c.cause_group, label: CAUSE[c.cause_group], value: c.late })),
      ...(rest > 0 ? [{ key: "__rest", label: "그 밖의 이유", value: rest }] : []),
      ...(unknown > 0 ? [{ key: UNK, label: "사유 확인 안 됨", value: unknown, muted: true }] : []),
    ];
  };
  if (!route || !best || !worst) return <Card><p className="text-ink-2">이 노선은 기록이 부족해요</p></Card>;

  const rRate = Math.round((1000 * route.late) / route.base) / 10;
  // 기간 날짜 수(양 끝 포함)로 나눠 하루 평균을 낸다. 전체 누적 편수·결항률보다 '하루에 몇 편'이 와닿는다는 의견(12/10)
  const ymd = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8) || 1);
  const days = Math.max(1, Math.round((ymd(h.period.to) - ymd(h.period.from)) / 864e5) + 1);
  const perDay = route.flights / days, cancelDay = route.cancelled / days;
  const per = `${h.period.from.slice(0, 4)}.${+h.period.from.slice(4, 6)}~${h.period.to.slice(0, 4)}.${+h.period.to.slice(4, 6)}`;
  const SRC = `항공정보포털 · 국내선 여객 출발편 · 15분 초과 지연`;

  const worstRate = airlines.length ? rate(airlines[0]) : 0;
  const details: Detail[] = [
    { id: "book-sum", label: "노선 숫자", body: (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="15분 넘게 늦은 비율" value={`${rRate}`} unit="%" note={`${per} 기록`} />
        <KpiTile label="한 편당 평균 출발 지연" value={`${route.avg_delay}`} unit="분" note="예정보다 늦게 뜬 시간 평균" />
        <KpiTile label="하루 평균 결항" value={cancelDay < 10 ? cancelDay.toFixed(1) : `${Math.round(cancelDay)}`} unit="편" note={`결항률 ${Math.round((1000 * route.cancelled) / route.flights) / 10}%`} />
        <KpiTile label="하루 평균 운항" value={`${Math.round(perDay)}`} unit="편" note={`${days.toLocaleString()}일 평균`} />
      </div>
    ) },
    { id: "book-hour", label: "시간대별", body: (
      <Card title="출발 시간대별 15분 넘게 늦은 비율">
        <BarChart
          bars={hours.map((x) => ({ key: x.h, label: `${x.h}시`, value: Math.round(1000 * rate(x)) / 10, tone: x === best ? "ok" : x === worst ? "bad" : undefined, tip: `${x.h}시 · 10번 중 ${tenOf(x.late, x.base)}번 · ${x.flights.toLocaleString()}편` }))}
          tickEvery={2}
          legend={[{ tone: "ok", label: "제일 덜 늦음" }, { tone: "bad", label: "제일 많이 늦음" }]}
        />
        <Src>{SRC} · {per} · {route.base.toLocaleString()}편</Src>
      </Card>
    ) },
    ...(arr === "제주" ? [{ id: "book-cancel", label: "월별 결항", body: <JejuCard h={h} dep={dep} /> }] : []),
    { id: "book-flight", label: "자주 늦는 편명", body: (
      <Card title="자주 늦는 편명">
        <div className="grid grid-cols-3 gap-3">
          {flights.map((f, i) => (
            <div key={f.flight} className={`flex min-w-0 flex-col items-center gap-2 rounded-[12px] border px-3 py-4 text-center ${i === 0 ? "border-bad/40 bg-bad/5" : "border-line"}`}>
              <span className={`num text-small font-semibold ${i === 0 ? "text-bad" : "text-ink-3"}`}>{i + 1}위</span>
              <span className="grid h-10 w-full place-items-center px-1"><AirlineLogo name={f.airline} className="h-8" /></span>
              <span className="num truncate text-body font-semibold text-ink">{f.flight}</span>
              <span className="num text-small text-ink-2">10번 중 <b className={i === 0 ? "text-bad" : "text-ink"}>{tenOf(f.late, f.base)}번</b> 늦음</span>
            </div>
          ))}
        </div>
        <Src>{SRC} · {per} · 지금 운항 중인 편명</Src>
      </Card>
    ) },
    { id: "book-cause", label: "늦는 이유", body: (
      <div className="grid gap-4 xl:grid-cols-2">
        {causes.length > 0 && (
          <Card title={`${dep} → ${arr} 늦는 이유`}>
            <Donut parts={toParts(causes, rc.unknown)}
              center={<span><b className="sf num block text-title leading-none text-bad">{Math.round((100 * causes[0].late) / ctot)}%</b><span className="text-cap text-ink-3">1위</span></span>} />
            <Src>{SRC} · {per}</Src>
          </Card>
        )}
        <Card title="국내선 전체 늦는 이유">
          <Donut parts={toParts(all, ac.unknown)}
            center={<span><b className="sf num block text-title leading-none text-bad">{Math.round((100 * all[0].late) / atot)}%</b><span className="text-cap text-ink-3">1위</span></span>} />
          <Src>{SRC} · {per}</Src>
        </Card>
      </div>
    ) },
    // RDS 마트 조회 카드(서버 /api/analysis). 정적 미리보기에서는 API가 없어 뺀다. API에는 공항 코드(GMP 등)를 넘긴다
    ...(process.env.NEXT_PUBLIC_ASSAC_STATIC_PREVIEW !== "1" && depCode && arrCode ? [{ id: "book-chain", label: "최근 30일 연쇄 지연", body: (
      <div className="grid gap-4 xl:grid-cols-3">
        <AnalysisCard dep={depCode} arr={arrCode} />
        <AnalysisCard dep={depCode} arr={arrCode} metric="turnaround" />
        <DelayOriginCard dep={depCode} arr={arrCode} />
      </div>
    ) }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* 맨 위: 이 노선에서 지연이 많은 항공사 순위(예약할 때 제일 먼저 보는 것). 시간대는 한 줄 부가 정보 */}
      <Card title={`${dep} → ${arr} 지연 많은 항공사`}>
        <ol className="flex flex-col">
          {airlines.map((a, i) => (
            <li key={a.airline} className="grid grid-cols-[28px_72px_minmax(0,1fr)] items-center gap-3 border-b border-line py-3 last:border-b-0 sm:grid-cols-[28px_88px_minmax(0,140px)_minmax(0,1fr)_120px]">
              <span className={`num text-sub font-bold ${i === 0 ? "text-bad" : "text-ink-3"}`}>{i + 1}</span>
              <AirlineLogo name={a.airline} className="h-7" />
              <span className="min-w-0">
                <span className="block truncate text-body font-semibold text-ink">{a.airline}</span>
                <span className="num block text-small text-ink-2 sm:hidden">10번 중 <b className={i === 0 ? "text-bad" : "text-ink"}>{tenOf(a.late, a.base)}번</b> 늦음 · 편당 평균 {a.avg_delay}분</span>
              </span>
              <span className="hidden h-2 rounded-full bg-chart sm:block"><span className={`block h-2 rounded-full ${i === 0 ? "bg-bad" : "bg-mute"}`} style={{ width: `${worstRate ? (100 * rate(a)) / worstRate : 0}%` }} /></span>
              <span className="num hidden text-right text-small text-ink-2 sm:block">10번 중 <b className={`text-body ${i === 0 ? "text-bad" : "text-ink"}`}>{tenOf(a.late, a.base)}번</b><span className="block text-cap text-ink-3">편당 평균 {a.avg_delay}분</span></span>
            </li>
          ))}
        </ol>
        <p className="mt-4 flex items-center gap-3 rounded-[12px] bg-accent-soft px-5 py-4 text-title font-semibold text-ink">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className="flex-none text-accent"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <span><b className="font-bold text-accent">{hourName(best.h)}</b> 비행기가 제일 덜 늦어요</span>
        </p>
        <Src>{SRC} · {per} · 지금 운항 중이고 100편 넘게 뜬 항공사 중 상위 3곳</Src>
      </Card>

      <BookPreview h={h} dep={dep} arr={arr} depCode={depCode} arrCode={arrCode} onRoute={onRoute} />

      {details.map((d) => <section key={d.id} id={d.id} className="scroll-mt-20">{d.body}</section>)}
    </div>
  );
}

type JejuWeather = { source: string; total: number; kinds: { kind: string; n: number }[]; after_2023: { weather_cancel: number; note: string }; by_month?: Record<string, { total: number; top: string; top_n: number }> };

function JejuCard({ h, dep }: { h: History; dep: string }) {
  const [W, setW] = useState<JejuWeather | null>(null);
  useEffect(() => { fetch(asset("/data/jeju_weather.json")).then((r) => r.json()).then(setW).catch(() => setW(null)); }, []);
  const jo = dep !== "제주" && h.jeju_month.some((r) => r.dep === dep) ? dep : "전체";
  const m = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, f: 0, c: 0, w: 0 }));
  h.jeju_month.filter((r) => r.m && (jo === "전체" || r.dep === jo)).forEach((r) => { const x = m[(r.m as number) - 1]; x.f += r.flights; x.c += r.cancelled; x.w += r.cancelled_weather; });
  const rate = (x: (typeof m)[number]) => (x.f ? x.c / x.f : 0);
  const per = (x: (typeof m)[number]) => Math.round(1000 * rate(x)) / 10;
  const top = m.reduce((a, b) => (rate(b) > rate(a) ? b : a));
  const low = m.reduce((a, b) => (rate(b) < rate(a) ? b : a));
  const ICON: Record<string, WxIcon> = { 눈: "snow", 바람: "wind", 태풍: "typhoon", 시정: "fog", 운고: "fog", 비: "rain", 뇌전: "storm" };
  const KO: Record<WxIcon, string> = { snow: "눈", wind: "바람", typhoon: "태풍", fog: "안개·낮은 구름", rain: "비", storm: "뇌우" };
  const iconOf = (mo: number) => { const b = W?.by_month?.[String(mo)]; return b && b.top_n >= 15 && b.top_n / b.total >= 0.4 ? ICON[b.top] : undefined; };
  return (
    <Card title={`${jo === "전체" ? "제주행" : `${jo} → 제주`} 월별 결항률 · ${top.m}월 최다`}
      right={<InfoTip><b className="font-medium text-ink">X</b> 월<br /><b className="font-medium text-ink">Y</b> 결항 ÷ 운항(%)<br />막대 위 아이콘 = 그 달 날씨 결항의 주된 원인({Object.values(KO).join("·")}), 2020~2022 제주행 기록 기준. 그 달 날씨 결항이 적거나 원인이 고르게 섞인 달은 표시 안 함</InfoTip>}>
      <BarChart bars={m.map((x) => ({ key: x.m, label: `${x.m}월`, value: per(x), icon: iconOf(x.m), tone: x === top ? "bad" : x === low && rate(low) > 0 ? "ok" : undefined, tip: `${x.m}월 · 100편 중 ${per(x)}편 결항${iconOf(x.m) ? ` · 날씨 결항 주원인 ${KO[iconOf(x.m)!]}(2020~2022)` : ""}` }))} height={200} legend={[...(rate(low) > 0 ? [{ tone: "ok" as const, label: "결항 제일 적은 달" }] : []), { tone: "bad", label: "결항 제일 많은 달" }]} />
      {(() => { const used = [...new Set(m.map((x) => iconOf(x.m)).filter((x): x is WxIcon => !!x))]; return used.length ? <p className="mt-2 flex flex-wrap gap-x-4 text-small text-ink-2">{used.map((k) => <span key={k}>{WX_EMOJI[k]} {KO[k]}</span>)}<span className="text-ink-3">= 그 달 날씨 결항의 주된 원인</span></p> : null; })()}
      <Src>항공정보포털 · 결항률 {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}</Src>
    </Card>
  );
}
