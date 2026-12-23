"use client";

// 편명을 고르기 전 지도: 그 시각에 떠 있는 비행기를 전부 띄운다. 비행기를 누르면 탑승권, "출발 정보 보기"로 내 편을 정한다.
// 위치는 LegMap과 같은 추정(기록된 이륙·착륙 시각 사이를 곡선으로 나눔, 실시간 위치 아님)
import { useEffect, useMemo, useState } from "react";
import MapGL, { AttributionControl, Layer, Marker, NavigationControl, Source } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Airports, Leg } from "@/lib/types";
import { clock } from "@/lib/words";
import { airTime } from "@/lib/fleet";
import { BoardingPass } from "@/components/BoardingPass";
import { bearing, bez, ctrl, PlaneIcon, STYLE, type P } from "@/components/LegMap";

const HINT_KEY = "jettae.mapHint";

const idOf = (l: Leg) => l.flight_no + l.dep_sched_at;
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

/** today = 오늘 편(실시간 완료 보고가 1분마다 채워짐). 다른 날에 다시 쓰지 않도록 부르는 쪽에서 key=날짜 를 준다 */
export function FleetMap({ legs, AP, onPick, today = false }: { legs: Leg[]; AP: Airports; onPick: (flightNo: string) => void; today?: boolean }) {
  const ko = (c: string | null) => (c ? AP[c]?.ko ?? c : "");
  const at = (c: string): P | null => (AP[c] ? [AP[c].lon, AP[c].lat] : null);

  // 지난 날은 이륙·착륙 기록이 둘 다 있는 편만, 오늘은 이륙했고 아직 안 내린 편도 지도에 올린다
  const flying = useMemo(() => legs.flatMap((l) => {
    const a = at(l.dep_airport), b = at(l.arr_airport), air = airTime(l, today);
    if (!a || !b || !air) return [];
    return [{ l, a, b, c: ctrl(a, b), ta: air[0], tb: air[1] }];
  }), [legs, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const t0 = flying.length ? Math.min(...flying.map((f) => f.ta)) : 6 * 60;
  const last = flying.length ? Math.max(...flying.map((f) => f.tb)) : 23 * 60;
  // 오늘은 지금까지만(뒤 시각은 아직 안 뜬 편이 빠져 실제보다 적게 보인다)
  const [now, setNow] = useState(nowMin);
  useEffect(() => { if (!today) return; const t = setInterval(() => setNow(nowMin()), 60000); return () => clearInterval(t); }, [today]);
  const t1 = today ? Math.max(t0, now) : last;

  // 처음 시각 = 지금 시각(그날 운항 시간 안으로)
  const [picked, setT] = useState<number | null>(null); // 막대로 고른 시각. 안 고르면 지금을 따라간다
  const tNow = Math.min(t1, Math.max(t0, picked ?? now));
  // 재생: 그날 첫 출발부터 끝(오늘은 지금)까지 약 20초에 돈다. 끝나면 다시 '지금'을 따라간다
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const step = Math.max(1, (t1 - t0) / 200);
    const id = setInterval(() => setT((t) => {
      const n = (t ?? t0) + step;
      if (n >= t1) { setPlaying(false); return null; }
      return n;
    }), 100);
    return () => clearInterval(id);
  }, [playing, t0, t1]);
  const play = () => { if (playing) { setPlaying(false); return; } setT(t0); setPlaying(true); };
  // 1분마다 편 목록이 새로 와도 열어 둔 탑승권이 닫히지 않게 편 이름으로 기억한다
  const [selId, setSelId] = useState<string | null>(null);
  const sel = selId ? legs.find((l) => idOf(l) === selId) ?? null : null;
  const setSel = (l: Leg | null) => setSelId(l && idOf(l));
  // 마우스를 올린 비행기(편명 이름표), 처음 온 사람에게 '눌러 보세요' 표시(한 번 누르면 이 브라우저에서는 다시 안 띄움)
  const [hov, setHov] = useState<Leg | null>(null);
  const [nudge, setNudge] = useState(false);
  useEffect(() => { try { setNudge(!localStorage.getItem(HINT_KEY)); } catch { /* 저장소를 못 쓰면 표시 안 함 */ } }, []);
  const open = (l: Leg) => {
    setSel(l); setNudge(false);
    try { localStorage.setItem(HINT_KEY, "1"); } catch { /* 무시 */ }
  };
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(m.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  const up = flying.filter((f) => tNow >= f.ta && tNow <= f.tb).map((f) => {
    const u = (tNow - f.ta) / (f.tb - f.ta), p = bez(f.a, f.c, f.b, u);
    return { ...f, p, head: bearing(p, bez(f.a, f.c, f.b, Math.min(1, u + 0.02))) };
  });

  const pts = Object.values(AP);
  const bounds: [P, P] = [[Math.min(...pts.map((a) => a.lon)) - 0.6, Math.min(...pts.map((a) => a.lat)) - 0.5], [Math.max(...pts.map((a) => a.lon)) + 0.6, Math.max(...pts.map((a) => a.lat)) + 0.5]];
  const s = sel && flying.find((f) => f.l === sel);
  const h = hov && !sel ? up.find((f) => f.l === hov) : undefined;
  // 표시할 비행기: 지도 가운데쯤(공항 사이) 떠 있는 편 하나
  const hint = nudge && !sel && up.length ? up[Math.floor(up.length / 2)] : undefined;
  const geo = {
    type: "FeatureCollection" as const,
    features: s ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: Array.from({ length: 33 }, (_, i) => bez(s.a, s.c, s.b, i / 32)) } }] : [],
  };

  return (
    <div>
      <div className="relative h-[70vh] min-h-[460px] overflow-hidden rounded-[8px] border border-line">
        <MapGL initialViewState={{ bounds, fitBoundsOptions: { padding: 30 } }} mapStyle={dark ? STYLE.dark : STYLE.light}
          attributionControl={false} dragRotate={false} scrollZoom={false} style={{ width: "100%", height: "100%" }} onClick={() => setSel(null)}>
          <AttributionControl compact position="bottom-right" />
          <NavigationControl position="top-right" showCompass={false} />
          <Source id="sel-route" type="geojson" data={geo}>
            <Layer id="sel-route" type="line" paint={{ "line-color": "#2563eb", "line-width": 3 }} layout={{ "line-cap": "round" }} />
          </Source>
          {Object.entries(AP).map(([c, a]) => (
            <Marker key={c} longitude={a.lon} latitude={a.lat} anchor="left">
              <div className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-ink ring-2 ring-surface" />
                <span className="text-small font-semibold text-ink [text-shadow:0_0_3px_var(--surface)]">{a.ko}</span>
              </div>
            </Marker>
          ))}
          {up.map((f) => (
            <Marker key={f.l.flight_no + f.l.dep_sched_at} longitude={f.p[0]} latitude={f.p[1]} anchor="center" rotation={f.head} rotationAlignment="map"
              onClick={(e) => { e.originalEvent.stopPropagation(); open(f.l); }}>
              <button aria-label={`${f.l.flight_no} ${ko(f.l.dep_airport)}→${ko(f.l.arr_airport)} 탑승권 열기`}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") setHov(f.l); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHov((x) => (x === f.l ? null : x)); }}
                className={`grid size-11 cursor-pointer touch-manipulation place-items-center transition hover:scale-125 ${sel === f.l ? "scale-125" : ""}`}><PlaneIcon size={24} /></button>
            </Marker>
          ))}
          {hint && (
            <Marker longitude={hint.p[0]} latitude={hint.p[1]} anchor="center" style={{ pointerEvents: "none" }}>
              <span aria-hidden="true" className="block size-10 animate-ping rounded-full bg-accent/60" />
            </Marker>
          )}
          {(h ?? hint) && (() => {
            const f = (h ?? hint)!;
            return (
              <Marker longitude={f.p[0]} latitude={f.p[1]} anchor="bottom" offset={[0, -18]} style={{ pointerEvents: "none" }}>
                <span className="num block whitespace-nowrap rounded-[6px] bg-sign px-2.5 py-1 text-small font-semibold text-sign-ink shadow-md">
                  {h ? <>{f.l.flight_no} <span className="font-normal text-sign-2">{ko(f.l.dep_airport)} → {ko(f.l.arr_airport)}</span></> : "눌러서 탑승권 보기"}
                </span>
              </Marker>
            );
          })()}
        </MapGL>
        <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-70px)] rounded-[6px] border border-line bg-surface/90 px-3 py-1.5 text-body backdrop-blur-sm">
          <span className="mb-1 block w-fit rounded-full bg-sign px-2 py-0.5 text-small font-semibold text-board-accent">{today ? "오늘 운항 · 시각표로 그린 위치" : "과거 운항 재생"}</span>
          <span className="num font-semibold">{clock(tNow)}</span> <span className="text-ink-2">{today && tNow === t1 ? "지금 떠 있는" : "그 시각 떠 있던"} 비행기 {up.length}대</span>
        </div>
        {sel && (
          <div className="absolute inset-x-3 bottom-3 top-3 z-10 flex flex-col gap-2 overflow-y-auto sm:right-auto sm:w-[360px]">
            <BoardingPass r={sel} ko={ko} compact onClose={() => setSel(null)} />
            <button onClick={() => onPick(sel.flight_no)} className="h-11 rounded-[8px] bg-accent px-3 text-body font-bold text-accent-ink hover:opacity-90">
              {sel.flight_no} 출발 정보 보기
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-3 text-small text-ink-3">
        <button type="button" onClick={play} aria-label={playing ? "일시 정지" : "처음부터 재생"} title={playing ? "일시 정지" : "처음부터 재생"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-bg hover:opacity-85 md:h-9 md:w-9">
          {playing
            ? <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" /></svg>
            : <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.2v11.6a.8.8 0 0 0 1.2.7l9-5.8a.8.8 0 0 0 0-1.4l-9-5.8A.8.8 0 0 0 4 2.2z" fill="currentColor" /></svg>}
        </button>
        <span className="flex-none text-ink-2">시각 바꾸기</span>
        <span className="num">{clock(t0)}</span>
        <input type="range" min={t0} max={t1} value={tNow} onChange={(e) => { setPlaying(false); setT(+e.target.value >= t1 ? null : +e.target.value); }} aria-label="시각 바꿔 보기" className="h-11 flex-1 md:h-auto" />
        <span className="num">{clock(t1)}</span>
      </div>
    </div>
  );
}
