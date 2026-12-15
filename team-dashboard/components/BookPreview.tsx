"use client";

// 예약할 때 · 미리 보기: 타려는 날짜·시간대(·항공사·편명)를 넣으면
//  1) 지금은 과거 통계(같은 노선·시간대·항공사)로 기본 답을 보여 주고
//  2) /api/predict 에 같은 조건을 보내 ML 예측이 붙어 있으면 그 결과를, 아니면 '준비 중'을 보여 준다.
// 요청·응답 형식: 04_문서/기준설계/예약_미리보기_predict_API.md (lib/predict.ts 의 타입과 같다)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { History } from "@/lib/types";
import { AIR_CODE, hourName, tenOf } from "@/lib/words";
import { findFlight, hhmm, normFlight } from "@/lib/flightLookup";
import { predictBand, predictLines, type PredictRequest, type PredictResponse } from "@/lib/predict";
import { Card, Src } from "@/components/ui";
import { SNAP } from "@/lib/snap";

const field = "num h-11 rounded-[4px] border border-line-strong bg-surface px-3 text-body text-ink focus:border-ink";
const lab = "flex flex-col gap-1.5 text-small font-medium text-ink-2";
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

type Ml = { state: "idle" | "loading" | "not_ready" | "error" } | { state: "ok"; r: PredictResponse };

export function BookPreview({ h, dep, arr, depCode, arrCode, onRoute }: { h: History; dep: string; arr: string; depCode?: string; arrCode?: string; onRoute: (dep: string, arr: string) => void }) {
  const hours = useMemo(() => h.route_hour.filter((x) => x.dep === dep && x.arr === arr && x.base >= 30).sort((a, b) => a.h - b.h), [h, dep, arr]);
  // 운항을 그만둔 항공사(하이에어 등)는 고르지 못하게 뺀다. 기준은 위 '지연 많은 항공사' 카드와 같다
  const airlines = useMemo(() => {
    const cut = `${h.period.to.slice(0, 6)}01`;
    const gone = new Set((h.airline_last ?? []).filter((a) => a.last_day < cut).map((a) => a.airline));
    return h.route_airline.filter((x) => x.dep === dep && x.arr === arr && x.base >= 30 && x.airline !== "" && !gone.has(x.airline)).map((x) => x.airline).sort();
  }, [h, dep, arr]);
  const [date, setDate] = useState(kstToday);
  const [hour, setHour] = useState(8);
  const [airline, setAirline] = useState("");
  const [flightNo, setFlightNo] = useState("");
  const [ml, setMl] = useState<Ml>({ state: "idle" });
  useEffect(() => { if (hours.length && !hours.some((x) => x.h === hour)) setHour(hours[0].h); }, [hours, hour]);

  const hr = hours.find((x) => x.h === hour);
  const al = airline ? h.route_airline.find((x) => x.dep === dep && x.arr === arr && x.airline === airline) : undefined;

  // 12/11: 버튼을 누르기 전엔 'ML 예측 준비 중'이 떠서 모델이 없는 것처럼 보였음 → 조건이 바뀌면 바로(0.4초 뒤) 예측을 부른다.
  // 늦게 온 옛 응답은 버린다(요청 순번). 편명은 형식이 맞을 때만 보낸다(입력 중인 반쪽 편명으로 오류가 나지 않게)
  // 항공사를 고르면 편명 앞 두 글자(대한항공 → KE)를 넣는다. 편명이 비었거나 다른 항공사 코드만 있을 때만(직접 쓴 편명은 안 건드림)
  const pickAirline = (a: string) => {
    setAirline(a);
    const cur = normFlight(flightNo), codes = Object.values(AIR_CODE);
    if (!cur || codes.includes(cur)) setFlightNo(a ? AIR_CODE[a] ?? "" : "");
  };
  const seq = useRef(0);
  const fno = normFlight(flightNo);
  const fnoOk = /^[A-Z0-9]{2}\d{1,4}$/.test(fno);
  // 편명만 써도 노선·시각·항공사를 맞춘다. 포털 편명 목록(지난달 시각표)을 먼저 쓰고,
  // 실시간 시각표(고른 날 → 없으면 오늘)에 있으면 그 시각으로 바꾼다
  const known = useMemo(() => (fnoOk ? findFlight(h.flight_list, fno, dep, arr) : null), [h.flight_list, fno, fnoOk, dep, arr]);
  const here = known?.dep === dep && known.arr === arr ? known : null;
  const fl = here && here.base >= 30 ? here : null;
  const often = !!fl && h.route_flight.some((x) => x.dep === dep && x.arr === arr && x.flight === fl.flight);
  // 다른 노선 편이면 노선을 그 편에 맞춘다. 입력 중인 번호(KE136 → KE1360)로 바뀌지 않게 잠깐 기다리고,
  // 편명마다 한 번만 맞춘다(그 뒤 노선을 직접 바꾸면 되돌리지 않음)
  const routed = useRef("");
  useEffect(() => {
    if (!known) { routed.current = ""; return; }
    if (here) { routed.current = fno; return; }
    if (routed.current === fno) return;
    const t = setTimeout(() => { routed.current = fno; onRoute(known.dep, known.arr); }, 800);
    return () => clearTimeout(t);
  }, [known, here, fno, onRoute]);
  const byCode = Object.entries(AIR_CODE).find(([, c]) => c === fno.slice(0, 2))?.[0];
  useEffect(() => { if (here && byCode) setAirline(airlines.includes(byCode) ? byCode : ""); }, [here, byCode, airlines]);
  const [live, setLive] = useState<{ key: string; t: { h: number; m: number } | null; today: boolean } | null>(null);
  const liveKey = `${fno}|${date}|${depCode}|${arrCode}`;
  useEffect(() => {
    if (SNAP || !fnoOk || !depCode) return;
    let stop = false;
    const kst = (iso: string) => { const t = new Date(Date.parse(iso) + 9 * 3600_000); return { h: t.getUTCHours(), m: t.getUTCMinutes() }; };
    const find = async (d: string) => {
      const r = await fetch(`/api/live/flight?no=${encodeURIComponent(fno)}&date=${d.replaceAll("-", "")}`).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { flights?: { direction: string; origin: string; destination: string; scheduledAt: string | null }[] } | null) : null;
      return j?.flights?.find((f) => f.direction === "DEP" && f.origin === depCode && (!arrCode || f.destination === arrCode) && f.scheduledAt) ?? null;
    };
    const t = setTimeout(async () => {
      const today = kstToday();
      let f = await find(date), fromToday = false;
      if (!f && date !== today) { f = await find(today); fromToday = !!f; }
      if (!stop) setLive({ key: liveKey, t: f?.scheduledAt ? kst(f.scheduledAt) : null, today: fromToday });
    }, 300);
    return () => { stop = true; clearTimeout(t); };
  }, [fno, fnoOk, depCode, arrCode, date, liveKey]);
  const cur = fnoOk && live?.key === liveKey ? live : null;
  const sched = useMemo(() => (cur?.t ? { ...cur.t, from: cur.today ? "today" : "live" } : here ? { ...hhmm(here.time), from: "usual" } : null), [cur, here]);
  useEffect(() => { if (sched && hours.some((x) => x.h === sched.h)) setHour(sched.h); }, [sched, hours]);
  const unknown = fnoOk && !known && cur !== null && !cur.t;
  const ask = useCallback(async () => {
    if (!depCode || !arrCode) return;
    const id = ++seq.current;
    const body: PredictRequest = { dep: depCode, arr: arrCode, date, hour: sched?.h ?? hour, ...(sched ? { minute: sched.m } : {}), ...(airline ? { airline } : {}), ...(fnoOk ? { flight_no: fno } : {}) };
    // 개인 사이트 사본에는 예측 서버가 없다
    if (SNAP) return setMl({ state: "not_ready" });
    setMl({ state: "loading" });
    try {
      const r = await fetch("/api/predict", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (id !== seq.current) return;
      if (r.status === 501) return setMl({ state: "not_ready" });
      if (!r.ok) throw new Error(String(r.status));
      const res = (await r.json()) as PredictResponse;
      if (id === seq.current) setMl({ state: "ok", r: res });
    } catch (e) {
      if (id !== seq.current) return;
      console.error("예측을 못 받음:", (e as Error).message);
      setMl({ state: "error" });
    }
  }, [depCode, arrCode, date, hour, airline, fno, fnoOk, sched]);
  useEffect(() => { const t = setTimeout(ask, 400); return () => clearTimeout(t); }, [ask]);

  return (
    <Card title="예매 전에 얼마나 늦어질지 미리 예측해 보세요" right={<span className="text-small text-ink-3">{dep} → {arr}</span>}>
      <p className="mb-4 text-body text-ink-2">날짜·시간대를 고르면 바로 나와요</p>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className={lab}>타는 날<input type="date" value={date} min={kstToday()} onChange={(e) => setDate(e.target.value)} className={`${field} w-[180px]`} /></label>
        <label className={lab}>출발 시간대
          <select value={hour} onChange={(e) => setHour(+e.target.value)} className={`${field} w-[140px]`}>
            {hours.map((x) => <option key={x.h} value={x.h}>{hourName(x.h)}</option>)}
          </select>
        </label>
        <label className={lab}>항공사(선택)
          <select value={airline} onChange={(e) => pickAirline(e.target.value)} className={`${field} w-[150px]`}>
            <option value="">상관없음</option>
            {airlines.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className={lab}>편명(선택)<input value={flightNo} onChange={(e) => setFlightNo(e.target.value)} placeholder={`예) ${AIR_CODE[airline] ?? "KE"}1157`} className={`${field} w-[140px] uppercase`} />
          {sched && <span className="num text-small font-normal text-ink-3">{sched.from === "usual" ? "보통 " : ""}{String(sched.h).padStart(2, "0")}:{String(sched.m).padStart(2, "0")} {sched.from === "usual" ? "출발" : `출발 예정${sched.from === "today" ? " (오늘 시각표)" : ""}`}</span>}
          {known && !here && <span className="text-small font-normal text-ink-3">{known.dep} → {known.arr} 편이에요</span>}
          {unknown && <span className="text-small font-normal text-ink-3">시각표에 없는 편명이에요</span>}</label>
        <button type="button" onClick={ask} disabled={!depCode || !arrCode} className="btn h-11 bg-accent px-6 text-accent-ink hover:bg-accent-strong disabled:opacity-40">미리 보기</button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-[12px] bg-subtle p-5">
          <p className="text-small font-medium text-ink-3">지난 기록으로 보면</p>
          {hr ? (
            <>
              <p className="sf mt-2 text-title leading-tight text-ink">{hourName(hour)} 비행기는 10번 중 <span className={tenOf(hr.late, hr.base) >= 3 ? "text-bad" : tenOf(hr.late, hr.base) >= 2 ? "text-warn" : "text-ok"}>{tenOf(hr.late, hr.base)}번</span> 15분 넘게 늦었어요</p>
            </>
          ) : <p className="mt-2 text-ink-2">이 시간대는 기록이 적어요</p>}
          {al && <p className="mt-2 text-body text-ink-2">{airline}은 이 노선에서 10번 중 {tenOf(al.late, al.base)}번 늦었어요</p>}
          {fl && <p className="mt-2 text-body text-ink-2">{fl.flight}편은 10번 중 {tenOf(fl.late, fl.base)}번 늦었어요{often ? "(이 노선에서 자주 늦는 편)" : ""}</p>}
        </div>
        <div className="rounded-[12px] border border-dashed border-line-strong p-5">
          {ml.state === "ok" ? (
            <>
              {(() => {
                const r = ml.r, band = predictBand(r);
                // 회귀 응답: 구간 배지 + "약 N분, 늦어도 M분 안쪽"
                if (band && r.predicted_delay_min != null) return (
                  <>
                    <p><span className={`inline-flex h-8 items-center rounded-full px-3 text-small font-semibold ${band.tone === "ok" ? "bg-ok/10 text-ok" : band.tone === "warn" ? "bg-warn/10 text-warn" : "bg-bad/10 text-bad"}`}>{band.label}</span></p>
                    {/* 12/11 건호님: "늦어도 N분" 대신 출발 시각으로. 분을 모르면 분으로.
                        12/11 멘토링: "보통 N분쯤" 한 줄만. "10번 중 8번" 줄은 뺌 */}
                    <p className="sf num mt-3 text-title leading-tight text-ink">{predictLines(r, sched).main}</p>
                  </>
                );
                // 12/11 건호님: 분류(15분 확률)는 안 씀 → 예전 응답이 와도 '몇 분 늦을지'만
                const m = r.expected_delay_min;
                return <p className="sf num text-title leading-tight text-ink">{m != null ? `약 ${Math.max(0, Math.round(m))}분` : "예측값 없음"}</p>;
              })()}
              {ml.r.reasons?.length ? <p className="mt-2 text-body text-ink-2">{ml.r.reasons.join(" · ")}이라 이렇게 예상해요</p> : null}
              {/* 12/11: 모델 이름·버전 대신 무엇으로 만든 예측인지 + 참고용 */}
              <p className="mt-4 border-t border-line pt-3 text-small text-ink-3">지난 운항 기록(노선·항공사·요일·시간대)으로 학습한 머신러닝 예측이에요. 날씨나 당일 사정에 따라 달라질 수 있으니 참고만 하세요</p>
            </>
          ) : (
            <p className="text-body text-ink-2">
              {ml.state === "loading" ? "예측을 불러오는 중…" : ml.state === "error" ? "예측을 불러오지 못했어요. 지난 기록을 보세요" : ml.state === "not_ready" ? "ML 예측 준비 중" : "조건을 고르면 바로 예측"}
            </p>
          )}
        </div>
      </div>
      <Src>항공정보포털 · {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)} · 국내선 여객 출발편 · 15분 초과 지연</Src>
    </Card>
  );
}
