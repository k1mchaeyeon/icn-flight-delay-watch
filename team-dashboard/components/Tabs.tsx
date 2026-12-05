"use client";

// 앱 셸: 왼쪽 사이드바(여정 4단계 + 데이터 기준) + 위쪽 헤더(페이지 제목 + 필터 한 줄) + 본문(최대 1440px)
import { useEffect, useMemo, useState } from "react";
import type { Airports, History, Leg, Questions, Satellite } from "@/lib/types";
import { dayLabel, hm, iso, shift, ymd } from "@/lib/words";
import { isHistory } from "@/lib/historyValid";
import { api, asset } from "@/lib/snap";
import { setWxImpact, withDemoWarning } from "@/lib/weather";
import { Card, DateInput, Select, Src, TextInput } from "@/components/ui";
import { FleetMap } from "@/components/FleetMap";
import { Logo } from "@/components/Logo";
import { Pictogram } from "@/components/Pictogram";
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
      setH(ok.reduce((a, b) => (b.period.to > a.period.to ? b : a)));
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
    if (!isQ && step !== "book" && fno) { u.set("f", fno); u.set("d", day); }
    if (wxDemo) u.set("wxdemo", "1");
    const q = u.toString();
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
  }, [ready, step, fno, day, isQ, wxDemo]);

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
    <div className="min-h-screen md:grid md:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="border-b border-line bg-surface text-ink md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-b-0 md:border-r">
        <div className="flex h-[72px] items-center px-5"><Logo /></div>
        <nav aria-label="여행 단계" className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] md:flex-col md:pb-0">
          {STEPS.map((s) => <NavItem key={s.id} id={s.id} label={s.label} on={step === s.id} go={() => setStep(s.id)} />)}
        </nav>
        <div className="mt-6 hidden px-5 pb-2 text-[13px] text-ink-3 md:block">더 깊이 보기</div>
        <nav aria-label="질문별 분석" className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] md:flex-col md:pb-0">
          {QSTEPS.map((s) => <NavItem key={s.id} id={s.id} label={s.label} on={step === s.id} go={() => setStep(s.id)} />)}
        </nav>
        <div className="num mt-auto hidden border-t border-line px-5 py-4 text-[12px] leading-5 text-ink-3 md:block">
          <div>운항 기록 {h.period.from.slice(0, 4)}.{+h.period.from.slice(4, 6)}~{h.period.to.slice(0, 4)}.{+h.period.to.slice(4, 6)}</div>
          {DAYS.length > 0 && <div>비행기별 기록 {dayLabel(DAYS[0])}~{dayLabel(DAYS[DAYS.length - 1])}</div>}
          <div>저장본 {savedAt} 기준</div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-10 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:px-6">
          {/* 제목·요약(왼쪽 두 줄)과 필터(오른쪽)를 나눠, 한 줄에 몰아 넣지 않는다 */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 items-center gap-3">
              {/* 공항 안내판처럼: 노랑 픽토그램 칸 + 한국어 제목 + 영어 병기 */}
              <span className="grid size-11 flex-none place-items-center rounded-[10px] bg-accent text-accent-ink"><Pictogram id={step} size={24} /></span>
              <div className="min-w-0">
              <h1 className="flex flex-wrap items-baseline gap-x-2.5 text-[22px] font-bold leading-tight tracking-[-0.02em]">
                {meta.label}
                <span className="text-[16px] font-normal tracking-normal text-ink-3">{meta.en}</span>
              </h1>
              <p className="num mt-0.5 truncate text-sm text-ink-2">
                {isQ ? `국내선 전체 · 회전 테이블 기준${Q ? ` · ${dayLabel(Q.period.from)}~${dayLabel(Q.period.to)}` : ""}`
                  : step === "book" ? `${dep} → ${arr} 노선의 지난 운항 기록`
                  : cur ? `${cur.flight_no} · ${ko(cur.dep_airport)} → ${ko(cur.arr_airport)} · ${dayLabel(day)} ${hm(cur.dep_sched_at)} 출발 예정` : "편명과 비행일을 골라 주세요"}
              </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isQ ? null : step === "book" ? (
                <>
                  <Select label="출발" value={dep} options={deps} onChange={setDep} />
                  <span aria-hidden="true" className="text-ink-3">→</span>
                  <Select label="도착" value={arr} options={arrs} onChange={setArr} />
                </>
              ) : (
                <>
                  <TextInput label="편명" value={fno} onChange={setFno} list="fnos" placeholder="예: KE1626" />
                  <datalist id="fnos">{flightNos.map((f) => <option key={f} value={f} />)}</datalist>
                  {fno && <button onClick={() => setFno("")} className="h-11 rounded-[8px] border border-line-strong px-3 text-sm text-ink-2 hover:bg-subtle hover:text-ink md:h-9">전체 비행기 보기</button>}
                  {DAYS.length > 0 && <DateInput label="비행일" value={iso(day)} min={iso(DAYS[0])} max={iso(DAYS[DAYS.length - 1])} onChange={(v) => goDay(ymd(v))} />}
                  {dayLoading && <span role="status" className="text-sm text-ink-3">{dayLabel(dayLoading)} 기록을 불러오는 중…</span>}
                  {dayError && !dayLoading && <span role="alert" className="text-sm text-ink-2">{dayLabel(dayError)} 기록을 불러오지 못했어요</span>}
                  {cur && <button onClick={share} className="h-11 rounded-[8px] border border-line-strong px-3 text-sm text-ink-2 hover:bg-subtle hover:text-ink md:h-9">{copied ? "복사됨" : "링크 복사"}</button>}
                </>
              )}
            </div>
          </div>
          {!isQ && step !== "book" && recent.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-ink-3">최근</span>
              {recent.map((f) => (
                <button key={f} onClick={() => setFno(f)} aria-pressed={f === fno}
                  className={`num h-11 rounded-full border px-3.5 font-semibold md:h-8 ${f === fno ? "border-sign bg-sign text-accent" : "border-line-strong text-ink-2 hover:bg-subtle hover:text-ink"}`}>{f}</button>
              ))}
            </div>
          )}
        </header>

        <main className="mx-auto max-w-[1440px] p-4 md:p-6">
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
                <div className="grid gap-4 xl:grid-cols-3">
                  <AnalysisCard dep={depCode} arr={arrCode} />
                  <AnalysisCard dep={depCode} arr={arrCode} metric="turnaround" />
                  <DelayOriginCard dep={depCode} arr={arrCode} />
                </div>
              )}
            </div>
          )}
          {!isQ && step !== "book" && !AP && <p className="text-ink-2">비행기별 기록을 불러오는 중이에요</p>}
          {/* 편명을 넣기 전: 출발 전 탭은 전체 비행기 지도, 나머지 탭은 안내 */}
          {!isQ && step !== "book" && AP && !fno && (step === "leave" ? (
            <Card title="그날 떠 있던 비행기 · 과거 운항 재생">
              <FleetMap legs={ROT[day] ?? []} AP={AP} onPick={setFno} />
              <Src>한국공항공사 API · {dayLabel(day)}</Src>
            </Card>
          ) : <p className="text-ink-2">위에 편명을 넣거나 &apos;출발 전&apos; 지도에서 비행기를 골라 주세요</p>)}
          {!isQ && step !== "book" && AP && fno && !cur && <p className="text-ink-2">{dayLabel(day)}에는 {fno}편 기록이 없어요</p>}
          {!isQ && step !== "book" && AP && cur && (
            <>
              {step === "leave" && <LeaveTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} />}
              {step === "airport" && <AirportTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} />}
              {step === "arrive" && <ArriveTab h={h} AP={AP} ROT={ROT} DAYS={DAYS} day={day} cur={cur} goDay={goDay} SAT={SAT} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/** 사이드바 한 줄: 픽토그램 칸 + 이름. 지금 있는 곳만 노랑 칸 */
function NavItem({ id, label, on, go }: { id: string; label: string; on: boolean; go: () => void }) {
  return (
    <button onClick={go} aria-current={on ? "page" : undefined}
      className={`flex min-w-max items-center gap-3 rounded-[10px] px-2 py-1.5 text-left text-[15px] md:min-w-0 ${on ? "bg-tile font-semibold text-ink" : "text-ink-2 hover:bg-subtle hover:text-ink"}`}>
      <span className={`grid size-8 flex-none place-items-center rounded-[8px] ${on ? "bg-accent text-accent-ink" : "bg-tile text-ink-2"}`}><Pictogram id={id} /></span>
      <span>{label}</span>
    </button>
  );
}
