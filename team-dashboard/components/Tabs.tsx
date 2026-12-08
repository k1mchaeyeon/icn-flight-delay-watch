"use client";

// 앱 셸: 먹색 유틸리티 띠(분석 링크) + 위 메뉴(여정 4단계) + 헤더(제목 + 필터 한 줄) + 본문(화면 폭 가득, 넓은 화면에서 양옆 여백 없이) + 먹색 마무리 띠
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Airports, History, Leg, Questions, Satellite } from "@/lib/types";
import { dayLabel, hm, iso, shift, ymd } from "@/lib/words";
import { isHistory } from "@/lib/historyValid";
import { pickHistory } from "@/lib/historyPick";
import { api, asset } from "@/lib/snap";
import { setWxImpact, withDemoWarning } from "@/lib/weather";
import { Card, DateInput, Select, Src, TextInput } from "@/components/ui";
import { FleetMap } from "@/components/FleetMap";
import { Logo } from "@/components/Logo";
import { BookTab } from "@/components/BookTab";
import { AnalysisCard, DelayOriginCard } from "@/components/ServingCards";
import { AirportTab, ArriveTab, LeaveTab } from "@/components/FlightTabs";
import { BlamePage, ChainBreakPage, OriginPage } from "@/components/QuestionPages";

const STEPS = [
  { id: "book", label: "예약할 때", en: "Booking" },
  { id: "leave", label: "출발 전", en: "Departure" },
  { id: "airport", label: "공항에서", en: "At the airport" },
  { id: "arrive", label: "도착", en: "Arrival" },
] as const;
// 분석(한 주제 = 한 페이지)
const QSTEPS = [
  { id: "q-chain", label: "지연 전파", en: "Knock-on delays" },
  { id: "q-blame", label: "앞 비행기 영향", en: "Late inbound aircraft" },
  { id: "q-origin", label: "지연 시작 공항", en: "Where delays start" },
] as const;
type StepId = (typeof STEPS)[number]["id"] | (typeof QSTEPS)[number]["id"];
const ALL = [...STEPS, ...QSTEPS];

// 회전 기록: RDS 스냅샷(/api/rotation, 매일 03시쯤 최근 15일 갱신)의 날짜 목록을 전부 받고, 행은 필요한 날만 받는다.
// 날짜 목록이나 첫 행을 못 받으면 빌드에 넣은 정적 파일(public/data/days.json·rotation_*.json)로 돌아간다
type RotSrc = "api" | "static";
const rotUrl = (src: RotSrc, d: string) => (src === "api" ? api(`/api/rotation?d=${d}`) : asset(`/data/rotation_${d}.json`));
const getJson = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
};
const isFull = (rows: Leg[]) => rows.filter((r) => r.dep_actual_at).length > rows.length * 0.8;
// 처음 받을 날: 기본 비행일(출발 기록이 다 찬 가장 최근 날) + 그 전날 + 지난주 같은 요일, 주소에 날짜가 있으면 그날도
async function loadRotation(src: RotSrc, want: string | null) {
  const days = src === "api" ? (await getJson<{ days: string[] }>(api("/api/rotation"))).days : await getJson<string[]>(asset("/data/days.json"));
  if (!days.length) throw new Error("no rotation days");
  const rot: Record<string, Leg[]> = {};
  const fetchDays = async (ds: string[]) => {
    const todo = [...new Set(ds)].filter((d) => days.includes(d) && !rot[d]);
    const rows = await Promise.all(todo.map((d) => getJson<Leg[]>(rotUrl(src, d))));
    todo.forEach((d, i) => { rot[d] = rows[i]; });
  };
  const last = days[days.length - 1], prev = days[days.length - 2];
  await fetchDays([last, ...(prev ? [prev] : []), ...(want ? [want] : [])]);
  const full = [last, prev].find((d) => d && rot[d] && isFull(rot[d])) ?? last;
  const day = want && rot[want] ? want : full;
  await fetchDays([shift(day, -1), shift(day, -7)]);
  return { src, days, rot, day };
}
const RECENT_KEY = "jettae.recent";

export function Tabs({ h: h0, savedAt }: { h: History; savedAt: string }) {
  // 과거 통계: 빌드에 넣은 history.json(h0)으로 먼저 그리고, RDS 운영 스냅샷을 받아 모양·기간이 맞으면 바꿔 끼운다
  // ?src=json 이면 RDS를 안 읽는다(전환 검증용). 실패하면 h0 그대로
  const [h, setH] = useState(h0);
  // 두 곳을 같이 받아 기간이 더 최근인 쪽을 쓴다: 사라님 airportal_serving.current_history, Airflow assac_daily_portal_web 의 /api/portal?kind=history
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("src") === "json") return;
    const get = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url} ${r.status}`))));
    Promise.allSettled([get(api("/api/history?target=serving")), get(api("/api/portal?kind=history"))]).then((res) => {
      const ok = res.flatMap((r) => (r.status === "fulfilled" && isHistory(r.value) && r.value.period.to >= h0.period.to ? [r.value as History] : []));
      res.forEach((r) => { if (r.status === "rejected") console.info("과거 통계 한 곳을 못 받음:", (r.reason as Error).message); });
      if (!ok.length) { console.info("과거 통계는 빌드에 넣은 파일을 씀"); return; }
      setH(pickHistory(h0, ok));
    });
  }, [h0]);
  // 공항경보 영향 수치: 매일 갱신되는 RDS 스냅샷이 있으면 바꾼다(없으면 lib/weather.ts 저장본)
  const [, setWxVer] = useState(0);
  useEffect(() => {
    fetch(api("/api/portal?kind=wx_impact")).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((x: unknown) => { if (setWxImpact(x)) setWxVer((v) => v + 1); })
      .catch((e: Error) => console.info("공항경보 영향은 저장본을 씀:", e.message));
  }, []);
  const [step, setStep] = useState<StepId>("book");
  const [dep, setDep] = useState(h.routes[0].dep);
  const arrs = h.routes.filter((r) => r.dep === dep).map((r) => r.arr);
  const [arrPick, setArr] = useState(h.routes[0].arr);
  const arr = arrs.includes(arrPick) ? arrPick : arrs[0];
  const deps = useMemo(() => [...new Set(h.routes.map((r) => r.dep))], [h]);

  // 비행기별 기록(회전 테이블)은 화면에서 받아 온다
  const [AP, setAP] = useState<Airports | null>(null);
  const [DAYS, setDays] = useState<string[]>([]);
  const [rotRaw, setRot] = useState<Record<string, Leg[]>>({});
  // ?wxdemo=1: 경보가 없는 날에도 배지를 보여 줄 수 있게 고른 편에 강풍경보를 넣는다(시연·캡처용, 이 값이 있을 때만)
  const [wxDemo, setWxDemo] = useState(false);
  const [SAT, setSat] = useState<Satellite | null>(null);
  const [Q, setQ] = useState<Questions | null>(null);
  // 질문별 분석: RDS 회전 스냅샷 전체 기간으로 계산한 /api/questions 를 쓰고, 노선별 지연률(od)만 저장본에서 가져온다.
  // API가 안 되면 저장본(questions.json) 전체를 쓴다
  useEffect(() => {
    const saved = fetch(asset("/data/questions.json")).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))) as Promise<Questions>;
    const live = fetch(api("/api/questions")).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    // 노선별 지연률(od)은 포털 자료: Airflow assac_daily_portal_web 의 RDS 스냅샷이 있으면 그걸, 없으면 저장본
    const od = fetch(api("/api/portal?kind=od")).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    Promise.allSettled([saved, live, od]).then(([s, l, o]) => {
      if (s.status !== "fulfilled") { console.error("질문별 분석 저장본을 못 받음:", s.reason); setQ(null); return; }
      if (l.status !== "fulfilled") console.info("질문별 분석은 저장본을 씀:", (l.reason as Error).message);
      const odOk = o.status === "fulfilled" && Array.isArray(o.value?.od) && o.value.od.length > 0 && o.value.od_period?.to;
      if (!odOk) console.info("노선별 지연률은 저장본을 씀");
      setQ({ ...s.value, ...(l.status === "fulfilled" ? l.value : {}), ...(odOk ? { od: o.value.od, od_period: o.value.od_period } : {}) });
    });
  }, []);
  const isQ = step.startsWith("q-");
  const [day, setDay] = useState("");
  const [fno, setFno] = useState("");
  const [rotSrc, setRotSrc] = useState<RotSrc>("api");
  const [dayLoading, setDayLoading] = useState<string | null>(null);
  const [dayError, setDayError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      // 공유 링크(?tab=&f=&d=)로 들어오면 그 편·날짜·탭으로 연다
      const u = new URLSearchParams(window.location.search);
      const tab = u.get("tab"), f = u.get("f"), d = u.get("d");
      const want = d && /^\d{8}$/.test(d) ? d : null;
      const rotation = loadRotation("api", want).catch((e: Error) => {
        console.info("회전 기록은 정적 파일을 씀:", e.message);
        return loadRotation("static", want);
      });
      const [ap, { src, days, rot, day: d0 }, sat] = await Promise.all([fetch(asset("/data/airports.json")).then((r) => r.json()), rotation, fetch(asset("/data/satellite.json")).then((r) => r.json()).catch(() => null)]);
      // 기본 비행일 = 출발 기록이 다 찬 가장 최근 날. 편명은 비워 둬서 처음엔 지도에 전체 비행기를 띄운다
      setAP(ap); setRotSrc(src); setDays(days); setRot(rot); setSat(sat); setDay(d0);
      if (f) setFno(f.toUpperCase());
      setWxDemo(u.get("wxdemo") === "1");
      if (tab && ALL.some((s) => s.id === tab)) setStep(tab as StepId);
      setReady(true);
    })();
  }, []);
  const [ready, setReady] = useState(false);
  const ROT = useMemo(() => {
    const picked = wxDemo && day ? rotRaw[day]?.find((x) => x.flight_no === fno) : undefined;
    return picked ? { ...rotRaw, [day]: withDemoWarning(rotRaw[day], picked) } : rotRaw;
  }, [rotRaw, wxDemo, day, fno]);
  const cur = day && ROT[day] ? ROT[day].find((x) => x.flight_no === fno) ?? null : null;

  // 지금 보는 탭·편·날짜를 주소에 담아 둔다(새로 고침·공유해도 그대로)
  useEffect(() => {
    if (!ready) return;
    const u = new URLSearchParams();
    if (step !== "book") u.set("tab", step);
    if (!isQ && step !== "book" && cur) { u.set("f", cur.flight_no); u.set("d", day); } // 다 친 편명만(치는 중엔 안 넣음)
    if (wxDemo) u.set("wxdemo", "1");
    const q = u.toString();
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
  }, [ready, step, cur, day, isQ, wxDemo]);

  // 최근 본 편명(이 브라우저에만 저장)
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")); } catch { /* 저장소를 못 쓰면 비워 둔다 */ } }, []);
  useEffect(() => {
    if (!cur) return;
    setRecent((r) => {
      const next = [cur.flight_no, ...r.filter((x) => x !== cur.flight_no)].slice(0, 5);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* 무시 */ }
      return next;
    });
  }, [cur?.flight_no]); // eslint-disable-line react-hooks/exhaustive-deps

  const [copied, setCopied] = useState(false);
  // HTTP 주소(ALB)에서는 navigator.clipboard가 막혀 있어서, 안 되면 숨긴 입력칸을 골라 execCommand로 복사한다
  const share = async () => {
    const url = window.location.href;
    // 휴대폰(터치)은 기본 공유 시트로 바로 카톡·문자에 보낸다. 취소해도 그대로 둔다
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title: cur ? `${cur.flight_no} · 제때` : "제때", url }); } catch { /* 취소 */ }
      return;
    }
    let ok = false;
    try { if (window.isSecureContext && navigator.clipboard) { await navigator.clipboard.writeText(url); ok = true; } } catch { /* 아래 방법으로 */ }
    if (!ok) {
      const t = document.createElement("textarea");
      t.value = url; t.setAttribute("readonly", ""); t.style.position = "absolute"; t.style.left = "-9999px";
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      document.body.removeChild(t);
    }
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
    else window.prompt("이 주소를 복사하세요", url);
  };
  // 아직 안 받은 날은 고를 때 받아 온다(어제·지난주 같은 요일 비교용 두 날도 같이)
  const fetchDay = (d: string) =>
    getJson<Leg[]>(rotUrl(rotSrc, d)).then((rows) => { setRot((prev) => (prev[d] ? prev : { ...prev, [d]: rows })); return rows; });
  const goDay = async (d: string, f?: string) => {
    if (!DAYS.includes(d)) return;
    setDayError(null);
    const extra = [shift(d, -1), shift(d, -7)].filter((x) => DAYS.includes(x) && !rotRaw[x]);
    extra.forEach((x) => fetchDay(x).catch((e: Error) => console.error("비교용 회전 기록을 못 받음:", e.message)));
    if (!rotRaw[d]) {
      setDayLoading(d);
      try { await fetchDay(d); }
      catch (e) { console.error("회전 기록을 못 받음:", (e as Error).message); setDayError(d); return; }
      finally { setDayLoading(null); }
    }
    setDay(d); if (f) setFno(f);
  };
  const flightNos = day && ROT[day] ? [...new Set(ROT[day].map((r) => r.flight_no))].sort() : [];
  const ko = (c: string) => AP?.[c]?.ko ?? c;
  const code = (name: string) => (AP ? Object.entries(AP).find(([, a]) => a.ko === name)?.[0] : undefined);
  const depCode = code(dep), arrCode = code(arr);
  const meta = ALL.find((s) => s.id === step)!;

  return (
    <div className="min-h-screen">
      {/* 먹색 유틸리티 띠: 서비스 설명 + 질문별 분석 링크(지금 보는 곳 = 밑줄) */}
      <div className="bg-sign text-sign-ink">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 px-4 text-[14px] md:px-6">
          <span className="hidden text-white/75 sm:inline">국내선 지연 정보</span>
          <nav aria-label="질문별 분석" className="flex flex-wrap items-center">
            <span className="mr-2 text-white/60">더 깊이 보기</span>
            {QSTEPS.map((s) => (
              <button key={s.id} onClick={() => setStep(s.id)} aria-current={step === s.id ? "page" : undefined}
                className={`h-11 px-2 md:h-9 ${step === s.id ? "text-white underline decoration-2 underline-offset-[6px]" : "text-white/80 hover:text-white"}`}>{s.label}</button>
            ))}
          </nav>
        </div>
      </div>
      {/* 위 메뉴: 로고 + 여정 4단계. 지금 있는 곳 = 파랑 밑줄 2px */}
      <div className="border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-10 px-4 md:h-16 md:flex-nowrap md:px-6">
          <div className="flex h-14 items-center"><Logo /></div>
          <nav aria-label="여행 단계" className="-mx-2 flex w-[calc(100%+16px)] overflow-x-auto md:w-auto">
            {STEPS.map((s) => <NavItem key={s.id} id={s.id} label={s.label} on={step === s.id} go={() => setStep(s.id)} />)}
          </nav>
        </div>
      </div>

      <div className="min-w-0">
        <header className="z-10 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:sticky md:top-0 md:px-6">
          {/* 위 줄 = 페이지 제목·요약, 아래 줄 = 고르는 칸(왼쪽부터 크게). 오른쪽 구석에 두면 잘 안 보인다는 의견(12/8)으로 옮김 */}
          <div className="flex min-w-0 items-center gap-3">
            {/* 제목: 한국어 + 영어 병기(작게 회색) */}
            <div className="min-w-0">
              <h1 className="sf flex flex-wrap items-baseline gap-x-3 text-[28px] leading-none">
                {meta.label}
                <span className="script text-[16px]">{meta.en}</span>
              </h1>
              <p className="num mt-2 truncate text-sm text-ink-3">
                {isQ ? `국내선 전체 · 회전 테이블 기준${Q ? ` · ${dayLabel(Q.period.from)}~${dayLabel(Q.period.to)}` : ""}`
                  : step === "book" ? `${dep} → ${arr} 노선의 지난 운항 기록`
                  : cur ? `${cur.flight_no} · ${ko(cur.dep_airport)} → ${ko(cur.arr_airport)} · ${dayLabel(day)} ${hm(cur.dep_sched_at)} 출발 예정` : "편명과 비행일을 골라 주세요"}
              </p>
            </div>
          </div>
          {!isQ && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              {step === "book" ? (
                <>
                  <Select label="출발" value={dep} options={deps} onChange={setDep} />
                  {h.routes.some((r) => r.dep === arr && r.arr === dep)
                    ? <button onClick={() => { setDep(arr); setArr(dep); }} aria-label="출발·도착 바꾸기" title="출발·도착 바꾸기"
                        className="grid size-11 place-items-center rounded-full border border-line-strong text-[18px] text-ink-2 hover:bg-subtle hover:text-ink">⇄</button>
                    : <span aria-hidden="true" className="text-ink-3">→</span>}
                  <Select label="도착" value={arr} options={arrs} onChange={setArr} />
                </>
              ) : (
                <>
                  <TextInput label="편명" value={fno} onChange={setFno} list="fnos" placeholder="편명 예) KE1626" />
                  <datalist id="fnos">{flightNos.map((f) => <option key={f} value={f} />)}</datalist>
                  {DAYS.length > 0 && <DateInput label="비행일" value={iso(day)} min={iso(DAYS[0])} max={iso(DAYS[DAYS.length - 1])} onChange={(v) => goDay(ymd(v))} />}
                  {fno && <button onClick={() => setFno("")} className="btn h-11 border border-ink px-5 text-ink hover:bg-subtle">{step === "leave" ? "다른 비행기 찾기" : "편명 지우기"}</button>}
                  {cur && <button onClick={share} className="btn h-11 border border-ink px-5 text-ink hover:bg-subtle">{copied ? "링크 복사됨" : "공유"}</button>}
                  {dayLoading && <span role="status" className="text-sm text-ink-3">{dayLabel(dayLoading)} 기록을 불러오는 중…</span>}
                  {dayError && !dayLoading && <span role="alert" className="text-sm text-ink-2">{dayLabel(dayError)} 기록을 불러오지 못했어요</span>}
                  {recent.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-sm md:border-l md:border-line md:pl-3">
                      <span className="text-ink-3">최근 본 편</span>
                      {recent.map((f) => (
                        <button key={f} onClick={() => setFno(f)} aria-pressed={f === fno}
                          className={`num h-11 rounded-full border px-3.5 font-semibold md:h-9 ${f === fno ? "border-ink bg-ink text-surface" : "border-line-strong text-ink hover:border-ink"}`}>{f}</button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </header>

        <main className="p-4 md:p-6">
          {step === "q-chain" && Q && <ChainBreakPage q={Q} />}
          {step === "q-blame" && Q && <BlamePage q={Q} AP={AP} />}
          {step === "q-origin" && Q && <OriginPage q={Q} AP={AP} />}
          {isQ && !Q && <p className="text-ink-2">질문별 분석 자료를 불러오는 중이에요</p>}
          {step === "book" && (
            <div className="space-y-4">
              <BookTab h={h} dep={dep} arr={arr} />
              {/* RDS 마트 조회 카드(서버 /api/analysis). 정적 미리보기에서는 API가 없어 숨긴다 */}
              {/* 노선 목록은 한글 공항 이름이라, API에는 airports.json으로 바꾼 공항 코드(GMP 등)를 넘긴다 */}
              {depCode && arrCode && (
                <details className="group rounded-[12px] border border-line bg-surface">
                  <summary className="flex h-14 cursor-pointer list-none items-center justify-between px-5 text-[16px] font-semibold text-ink md:px-6 [&::-webkit-details-marker]:hidden">
                    <span>최근 30일 회전 분석</span>
                    <span aria-hidden="true" className="text-ink-3 transition-transform group-open:rotate-180">▾</span>
                  </summary>
                  <div className="grid gap-4 p-4 pt-0 xl:grid-cols-3">
                    <AnalysisCard dep={depCode} arr={arrCode} />
                    <AnalysisCard dep={depCode} arr={arrCode} metric="turnaround" />
                    <DelayOriginCard dep={depCode} arr={arrCode} />
                  </div>
                </details>
              )}
            </div>
          )}
          {!isQ && step !== "book" && !AP && <p className="text-ink-2">비행기별 기록을 불러오는 중이에요</p>}
          {/* 편명이 없거나 아직 다 안 넣었을 때: '내 비행기 찾기' 안내(출발 전 탭은 전체 비행기 지도까지) */}
          {!isQ && step !== "book" && AP && !cur && (
            <FindFlight fno={fno} day={day} legs={ROT[day] ?? []} ko={ko} pick={setFno} map={step === "leave"} goLeave={() => setStep("leave")}>
              <FleetMap legs={ROT[day] ?? []} AP={AP} onPick={setFno} />
              <Src>한국공항공사 API · {dayLabel(day)}</Src>
            </FindFlight>
          )}
          {!isQ && step !== "book" && AP && cur && (
            <>
              {step === "leave" && <LeaveTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} Q={Q} />}
              {step === "airport" && <AirportTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} />}
              {step === "arrive" && <ArriveTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} />}
            </>
          )}
        </main>

        {/* 먹색 마무리 띠: 다른 단계로 가는 알약 탭 + 데이터 기준 */}
        <section aria-label="다른 단계" className="mt-10 bg-sign px-4 py-14 text-sign-ink md:px-6 md:py-16">
          <div>
            <h2 className="sf text-[32px] leading-none md:text-[40px]">다른 단계</h2>
            <div className="mt-8 flex flex-wrap gap-2">
              {[...STEPS, ...QSTEPS].map((s) => (
                <button key={s.id} onClick={() => { setStep(s.id); window.scrollTo({ top: 0 }); }} aria-current={step === s.id ? "page" : undefined}
                  className={`h-11 rounded-full px-5 text-[16px] font-medium ${step === s.id ? "bg-white text-[#1a1a1a]" : "border border-white/40 text-white hover:bg-white/10"}`}>{s.label}</button>
              ))}
            </div>
            <p className="num mt-10 text-[13px] leading-5 text-white/60">
              운항 기록 {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}
              {DAYS.length > 0 && <> · 비행기별 기록 {dayLabel(DAYS[0])}~{dayLabel(DAYS[DAYS.length - 1])}</>}
              <> · 저장본 {savedAt} 기준</>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * 내 비행기 찾기(편명을 고르기 전 화면). 할 일을 먼저 말한다: 편명을 알면 위 칸에, 모르면 지도에서.
 * 편명을 치는 중이면 맞는 편을 바로 골라 누를 수 있게 보여 준다(다 치기 전에 '기록 없음'이 뜨지 않게)
 */
function FindFlight({ fno, day, legs, ko, pick, map, goLeave, children }: {
  fno: string; day: string; legs: Leg[]; ko: (c: string) => string; pick: (f: string) => void; map: boolean; goLeave: () => void; children: ReactNode;
}) {
  const byNo = new Map<string, Leg>();
  [...legs].sort((a, b) => a.dep_sched_at.localeCompare(b.dep_sched_at)).forEach((l) => { if (!byNo.has(l.flight_no)) byNo.set(l.flight_no, l); });
  const all = [...byNo.values()];
  const q = fno.trim();
  const hits = q ? all.filter((l) => l.flight_no.includes(q)).sort((a, b) => a.flight_no.localeCompare(b.flight_no)).slice(0, 8) : [];
  // 예시: 그날 아침·낮·저녁 편 하나씩
  const examples = all.length ? [0.2, 0.5, 0.8].map((r) => all[Math.floor(r * (all.length - 1))]).filter((l, i, a) => a.indexOf(l) === i) : [];
  const chips = q ? hits : examples;
  const chip = (l: Leg) => (
    <button key={l.flight_no} onClick={() => pick(l.flight_no)}
      className="flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-line-strong bg-surface px-3.5 text-[15px] hover:border-ink hover:bg-subtle">
      <b className="num font-bold text-ink">{l.flight_no}</b>
      <span className="num text-ink-2">{ko(l.dep_airport)} → {ko(l.arr_airport)} · {hm(l.dep_sched_at)}</span>
    </button>
  );
  return (
    <Card title="내 비행기 찾기">
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <p className="text-[16px] font-semibold text-ink">편명으로</p>
          <p className="mt-1 text-[15px] text-ink-2">위 편명 칸에 입력</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {q && !hits.length
              ? <p role="status" className="text-[15px] text-ink-2">{dayLabel(day)} 운항편 중 &apos;{q}&apos; 없음 · 비행일 확인</p>
              : <>{!q && <span className="self-center text-[13px] text-ink-3">이날 운항편</span>}{chips.map(chip)}</>}
          </div>
        </div>
        <div>
          <p className="text-[16px] font-semibold text-ink">지도에서</p>
          {map
            ? <p className="mt-1 text-[15px] text-ink-2">비행기 선택 → 탑승권 → <b className="text-ink">출발 정보 보기</b></p>
            : <>
                <p className="mt-1 text-[15px] text-ink-2">출발 전 탭 지도에서 선택</p>
                <button onClick={goLeave} className="mt-3 h-11 rounded-[8px] border border-line-strong px-3.5 text-[15px] text-ink hover:bg-subtle">지도 열기</button>
              </>}
        </div>
      </div>
      {map && <div className="mt-5">{children}</div>}
    </Card>
  );
}

/** 위 메뉴 한 칸: 글자만. 지금 있는 곳 = 파랑 밑줄 2px */
function NavItem({ label, on, go }: { id: string; label: string; on: boolean; go: () => void }) {
  return (
    <button onClick={go} aria-current={on ? "page" : undefined}
      className={`relative h-12 flex-none whitespace-nowrap px-3 text-[16px] md:h-16 ${on ? "font-semibold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:bg-accent" : "text-ink-2 hover:text-ink"}`}>
      {label}
    </button>
  );
}
