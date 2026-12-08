"use client";

// 예약할 때: 답 → KPI → [시간대·결항] → [항공사·편명] → [지연 사유] 노선(전국은 접어 둠)
import type { Cause, History, RouteFlight, RouteHour } from "@/lib/types";
import { CAUSE, UNKNOWN_CAUSE, hourName, late10, tenOf } from "@/lib/words";
import { useEffect, useState } from "react";
import { Airline, AirlineLogo, Card, InfoTip, KpiTile, Src, Table, Verdict, type Col } from "@/components/ui";
import { BarChart, type WxIcon } from "@/components/charts";
import { asset } from "@/lib/snap";

export function BookTab({ h, dep, arr }: { h: History; dep: string; arr: string }) {
  const same = <T extends { dep?: string; arr?: string }>(x: T) => x.dep === dep && x.arr === arr;
  const rate = (x: { late: number; base: number }) => x.late / x.base;
  const route = h.routes.find(same);
  const cut = `${h.period.to.slice(0, 6)}01`;
  const active = new Set((h.airline_last ?? []).filter((a) => a.last_day >= cut).map((a) => a.airline));
  const isActive = (name: string) => !h.airline_last || active.has(name);

  const hours = h.route_hour.filter(same).filter((x) => x.base >= 200 && x.h >= 6).sort((a, b) => a.h - b.h);
  const best = hours.reduce<RouteHour | null>((m, x) => (!m || rate(x) < rate(m) ? x : m), null);
  const worst = hours.reduce<RouteHour | null>((m, x) => (!m || rate(x) > rate(m) ? x : m), null);
  const airlines = h.route_airline.filter(same).filter((a) => isActive(a.airline)).sort((a, b) => rate(b) - rate(a)).slice(0, 3);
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
  const withUnknown = (rows: Cause[], n: number) => (n > 0 ? [...rows, { cause_group: UNK, late: n }] : rows);
  const causeName = (c: Cause) => (c.cause_group === UNK ? <span className="text-ink-3">사유 확인 안 됨</span> : CAUSE[c.cause_group]);
  if (!route || !best || !worst) return <Card><p className="text-ink-2">이 노선은 기록이 부족해요</p></Card>;

  const rRate = Math.round((1000 * route.late) / route.base) / 10;
  const per = `${h.period.from.slice(0, 4)}.${+h.period.from.slice(4, 6)}~${h.period.to.slice(0, 4)}.${+h.period.to.slice(4, 6)}`;
  const SRC = `항공정보포털 · 국내선 여객 출발편 · 15분 초과 지연`;
  const flCols: Col<RouteFlight>[] = [
    { key: "rk", label: "순위", width: "48px", render: (f) => <span className="text-ink-2">{flights.indexOf(f) + 1}</span> },
    { key: "no", label: "편명", render: (f) => <span className="font-medium">{f.flight}</span> },
    { key: "al", label: "항공사", render: (f) => <Airline name={f.airline} /> },
    { key: "ten", label: "늦게 뜬 횟수", align: "right", render: (f) => <span className={flights.indexOf(f) === 0 ? "font-semibold text-bad" : ""}>10번 중 {tenOf(f.late, f.base)}번</span> },
    { key: "n", label: "운항", align: "right", wide: true, render: (f) => `${f.base.toLocaleString()}번` },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Verdict tone="ok" label={`${dep} → ${arr} · 시간대별 지연`} value={`${hourName(best.h).replace("오전 ", "").replace("오후 ", "")}`}
        unit="" title={<>{hourName(best.h)} 비행기가 제일 덜 늦어요</>}
        reason={`${hourName(best.h)}는 ${tenOf(best.late, best.base) <= 0 ? "거의 안 늦고" : `10번 중 ${tenOf(best.late, best.base)}번`}, ${hourName(worst.h)}는 10번 중 ${tenOf(worst.late, worst.base)}번 늦어요`}
        action={`예약은 ${hourName(best.h)} 전후 비행기로`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="15분 넘게 늦게 뜬 비율" value={`${rRate}`} unit="%" note={`${h.period.from.slice(0, 4)}~${h.period.to.slice(0, 4)}년 기록`} />
        <KpiTile label="평균 지연" value={`${route.avg_delay}`} unit="분" />
        <KpiTile label="결항률" value={`${Math.round((1000 * route.cancelled) / route.flights) / 10}`} unit="%" note={`${route.cancelled.toLocaleString()}편 결항`} />
        <KpiTile label="운항 편수" value={route.flights.toLocaleString()} unit="편" />
      </div>

      <Section title="시간대·결항" />
      <Card title="출발 시간대별 15분 넘게 늦게 뜬 비율">
        <BarChart
          bars={hours.map((x) => ({ key: x.h, label: `${x.h}시`, value: Math.round(1000 * rate(x)) / 10, tone: x === best ? "ok" : undefined, tip: `${x.h}시 · 10번 중 ${tenOf(x.late, x.base)}번 · ${x.flights.toLocaleString()}편` }))}
          tickEvery={2}
          legend={[{ tone: "ok", label: "제일 덜 늦는 시간" }]}
        />
        <Src>{SRC} · {per} · {route.base.toLocaleString()}편</Src>
      </Card>
      {arr === "제주" && <JejuCard h={h} dep={dep} />}

      <Section title="항공사·편명" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="지연이 많은 항공사">
          <div className="grid grid-cols-3 gap-3">
            {airlines.map((a, i) => (
              <div key={a.airline} className={`flex min-w-0 flex-col items-center gap-3 rounded-[8px] border px-3 py-5 text-center ${i === 0 ? "border-bad bg-[color-mix(in_srgb,var(--bad)_6%,var(--surface))]" : "border-line"}`}>
                <span className={`num text-sm font-semibold ${i === 0 ? "text-bad" : "text-ink-3"}`}>{i + 1}위</span>
                <span className="grid h-14 w-full place-items-center px-1"><AirlineLogo name={a.airline} className="h-10 sm:h-12" /></span>
                <span className="truncate text-base font-semibold text-ink">{a.airline}</span>
                <span className="num text-sm text-ink-2">10번 중 <b className={i === 0 ? "text-bad" : "text-ink"}>{tenOf(a.late, a.base)}번</b> 늦음<br />평균 {a.avg_delay}분</span>
              </div>
            ))}
          </div>
          <Src>{SRC} · {per}</Src>
        </Card>
        <Card title="자주 늦는 편명">
          <Table cols={flCols} rows={flights} rowKey={(f) => f.flight} />
          <Src>{SRC} · {per} · 지금 운항 중인 편명</Src>
        </Card>
      </div>

      <Section title="지연 사유" />
      <div className="flex flex-col gap-4">
        {causes.length > 0 && (
          <Card title={`${dep} → ${arr} 늦는 이유 · 10대 중 ${Math.round((10 * causes[0].late) / ctot)}대는 ${CAUSE[causes[0].cause_group]}`}>
            <Table cols={[
              { key: "c", label: "이유", render: causeName },
              { key: "v", label: "늦은 비행기 100대 중", align: "right", render: (c) => `${Math.max(1, Math.round((100 * c.late) / ctot))}대` },
            ]} rows={withUnknown(causes.slice(0, 4), rc.unknown)} rowKey={(c) => c.cause_group} />
            <Src>{SRC} · {per}</Src>
          </Card>
        )}
        <details className="group min-w-0 overflow-hidden rounded-[12px] border border-line bg-surface">
          <summary className="flex h-14 cursor-pointer list-none items-center justify-between px-5 text-[16px] font-semibold text-ink md:px-6 [&::-webkit-details-marker]:hidden">
            국내선 전체 지연 사유
            <span aria-hidden="true" className="text-ink-3 transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="px-5 pb-5 md:px-6">
          <Table cols={[
            { key: "r", label: "순위", width: "56px", render: (c) => <span className="text-ink-2">{c.cause_group === UNK ? "–" : all.indexOf(c) + 1}</span> },
            { key: "c", label: "이유", render: (c) => <span className={causes[0] && c.cause_group === causes[0].cause_group ? "font-semibold" : ""}>{causeName(c)}</span> },
            { key: "v", label: "늦은 비행기 100대 중", align: "right", render: (c) => `${Math.max(1, Math.round((100 * c.late) / atot))}대` },
          ]} rows={withUnknown(all.slice(0, 5), ac.unknown)} rowKey={(c) => c.cause_group} />
          <Src>{SRC} · {per}</Src>
          </div>
        </details>
      </div>
    </div>
  );
}

/** 카드 묶음 제목 */
function Section({ title }: { title: string }) {
  return <h2 className="mt-4 text-[19px] font-bold tracking-[-0.01em] text-ink">{title}</h2>;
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
  const ICON: Record<string, WxIcon> = { 눈: "snow", 바람: "wind", 태풍: "typhoon", 시정: "fog", 운고: "fog", 비: "rain", 뇌전: "storm" };
  const KO: Record<WxIcon, string> = { snow: "눈", wind: "바람", typhoon: "태풍", fog: "안개·낮은 구름", rain: "비", storm: "뇌우" };
  const iconOf = (mo: number) => { const b = W?.by_month?.[String(mo)]; return b && b.top_n >= 15 && b.top_n / b.total >= 0.4 ? ICON[b.top] : undefined; };
  return (
    <Card title={`${jo === "전체" ? "제주행" : `${jo} → 제주`} 월별 결항률 · ${top.m}월 최다`}
      right={<InfoTip><b className="font-medium text-ink">X</b> 월<br /><b className="font-medium text-ink">Y</b> 결항 ÷ 운항(%)<br />막대 위 아이콘 = 그 달 날씨 결항의 주된 원인({Object.values(KO).join("·")}), 2020~2022 제주행 기록 기준. 그 달 날씨 결항이 적거나 원인이 고르게 섞인 달은 표시 안 함</InfoTip>}>
      <BarChart bars={m.map((x) => ({ key: x.m, label: `${x.m}월`, value: per(x), icon: iconOf(x.m), tone: x === top ? "bad" : undefined, tip: `${x.m}월 · 100편 중 ${per(x)}편 결항${iconOf(x.m) ? ` · 날씨 결항 주원인 ${KO[iconOf(x.m)!]}(2020~2022)` : ""}` }))} height={200} />
      <Src>항공정보포털 · 결항률 {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}</Src>
    </Card>
  );
}
