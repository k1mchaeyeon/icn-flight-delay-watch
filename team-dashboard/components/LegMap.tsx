"use client";

// 지도(MapLibre) 위에 공항 15곳, 이 기체의 그날 경로(지연 도미노), 내 비행기의 추정 위치를 그린다.
// chain 을 주면 선 색 = 그 편 출발 지연, 번호 = 비행 순서, 내 편 뒤 편은 흐리게(내 지연에는 영향 없음).
// 위치는 기록된 이륙·착륙 시각 사이를 곡선으로 나눈 추정(실시간 위치 아님). 슬라이더로 시각을 바꿔 본다.
// 바탕 지도: CARTO Basemaps(키 없음, 출처 표기 필요)
import { kstHm, type LivePosition } from "@/lib/live";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import MapGL, { AttributionControl, Layer, Marker, NavigationControl, Source } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Airports, Leg } from "@/lib/types";
import type { CascadeLeg } from "@/lib/cascade";
import type { PosState } from "@/lib/liveTimes";
import { clock, delayTone, hm, mins } from "@/lib/words";

export const STYLE = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
};

export function PlaneIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1.5c.8 0 1.4.9 1.4 2.2v5.6l8.1 4.7v2.1l-8.1-2.5v4.9l2.4 1.9V22L12 21l-3.8 1v-1.6l2.4-1.9v-4.9l-8.1 2.5V14l8.1-4.7V3.7c0-1.3.6-2.2 1.4-2.2z"
        fill="#f59e0b" stroke="#0b0c0e" strokeWidth="0.8" />
    </svg>
  );
}

export type P = [number, number]; // [lon, lat]
// 두 공항 사이를 살짝 휜 곡선(2차 베지에)으로
export const ctrl = (a: P, b: P): P => [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.18, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.18];
export const bez = (a: P, c: P, b: P, u: number): P => { const q = 1 - u; return [q * q * a[0] + 2 * q * u * c[0] + u * u * b[0], q * q * a[1] + 2 * q * u * c[1] + u * u * b[1]]; };
// 같은 두 공항을 여러 번 오가면 k 를 키워 곡선이 겹치지 않게
const bend = (a: P, b: P, k: number): P => [(a[0] + b[0]) / 2 + (b[1] - a[1]) * k, (a[1] + b[1]) / 2 - (b[0] - a[0]) * k];
// 지도 칠은 CSS 변수를 못 읽어서 globals.css 값을 그대로 쓴다
const TONE = {
  light: { ok: "#15803d", warn: "#b45309", bad: "#b91c1c", none: "#8a93a6" },
  dark: { ok: "#22c55e", warn: "#f59e0b", bad: "#ef4444", none: "#8a93a6" },
};
export const bearing =(from: P, to: P) => (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI;

/** pass: 비행기·공항을 누르면 지도 위 왼쪽 패널로 여는 내용(탑승권) */
/** live: 오늘 편이고 실시간 운항 API가 켜져 있을 때. position 이 있으면 관측(또는 rev25 추정) 위치에 핀, null 이면 핀을 숨기고 시각표 위치도 그리지 않는다 */
/** via: 내 편 출발 전이라 같은 기체의 앞 편 위치를 쓸 때 그 편명 */
export type LiveView = { position: LivePosition | null; via?: string };
export function LegMap({ legs, cur, AP, pass, chain, live, fill = false, why = "replay" }: { legs: Leg[]; cur: Leg; AP: Airports; pass?: (close: () => void) => ReactNode; chain?: CascadeLeg[]; live?: LiveView | null; fill?: boolean; why?: PosState }) {
  const [open, setOpen] = useState(false);
  const t0 = (mins(legs[0].dep_actual_at || legs[0].dep_sched_at) ?? 0) - 20;
  const t1 = (mins(cur.arr_actual_at || cur.arr_sched_at) ?? 0) + 10;
  // noPos(오늘 편인데 실시간 위치 없음): 재생하지 않고 지금 시각의 시각표 위치에 둔다(흐리게, '실시간 위치 없음' 표시)
  const nowMin = () => { const d = new Date(Date.now() + 9 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const noPos = why === "landed" || why === "before" || why === "lost";
  const [tNow, setT] = useState(() => (why === "landed" ? Math.min(t1, mins(cur.arr_actual_at) ?? t1) : noPos ? Math.min(t1, Math.max(t0, nowMin())) : Math.max(t0, (mins(cur.dep_sched_at) ?? 0) - 60)));
  // 시각 슬라이더 대신 자동 재생(팀원 테스트 12/10: 슬라이더를 왜 움직이는지 모르겠다는 의견). 처음부터 약 20초에 끝까지 돈다
  const [playing, setPlaying] = useState(!live && !noPos);
  // 실시간 값이 늦게 들어와 상태가 바뀌면(재생 → 도착·출발 전·위치 없음) 재생을 멈춘다. 안 그러면 재생이 끝까지 가서 도착 시각이 어긋남
  useEffect(() => { if (noPos || live) setPlaying(false); }, [noPos, live]);
  const idx = legs.indexOf(cur), prevLeg = idx > 0 ? legs[idx - 1] : null;
  // 시각표 위치를 흐리게 그리는 건 '추정'일 때만: 비행 중인데 위치 없음, 앞 편이 아직 안 내렸는데 출발 전. 도착함·첫 편 대기·앞 편 도착은 사실이라 그대로
  const guess = why === "lost" || (why === "before" && !!prevLeg && !prevLeg.arr_actual_at);
  // 실시간 운항 값이 늦게 들어와 도착 시각(t1)이 당겨지면 시각이 범위 밖에 남지 않게 맞춘다
  useEffect(() => { setT((t) => Math.min(t1, Math.max(t0, t))); }, [t0, t1]);
  // 실시간 운항으로 도착이 확인되면(값이 늦게 들어와도) 도착 시각에 세운다
  const arrM = mins(cur.arr_actual_at);
  useEffect(() => { if (why === "landed" && arrM != null) { setPlaying(false); setT(Math.min(t1, arrM)); } }, [why, arrM, t1]);
  useEffect(() => {
    if (!playing || live) return;
    const step = Math.max(1, (t1 - t0) / 200);
    const id = setInterval(() => setT((t) => {
      if (t + step >= t1) { setPlaying(false); return t1; }
      return t + step;
    }), 100);
    return () => clearInterval(id);
  }, [playing, live, t0, t1]);
  const play = () => { if (tNow >= t1) setT(t0); setPlaying((v) => !v || tNow >= t1); };
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(m.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const ko = (c: string) => AP[c]?.ko ?? c;
  const at = (c: string): P | null => (AP[c] ? [AP[c].lon, AP[c].lat] : null);

  const myIdx = legs.indexOf(cur);
  // 내 편까지 지연이 끊기지 않고 넘어온 편만 색칠, 나머지는 회색
  const hotFrom = useMemo(() => {
    let j = myIdx;
    while (chain && j > 0 && chain[j].carriedMin > 0) j--;
    return j;
  }, [chain, myIdx]);
  const routes = useMemo(() => {
    const seen: Record<string, number> = {};
    return legs.map((l, i) => {
      const a = at(l.dep_airport), b = at(l.arr_airport);
      if (!a || !b) return null;
      const key = `${l.dep_airport}-${l.arr_airport}`;
      const c = chain ? bend(a, b, 0.14 + 0.09 * (seen[key] = (seen[key] ?? -1) + 1)) : ctrl(a, b);
      const cl = chain?.[i];
      const hot = myIdx >= 0 && i >= hotFrom && i <= myIdx;
      const tone = !hot || !cl || (l.dep_delay_gate_est_min == null && !cl.changed) ? "none" : delayTone(cl.depDelayMin) ?? "ok";
      return { l, i, a, b, c, tone, hot, after: myIdx >= 0 && i > myIdx, mid: bez(a, c, b, 0.5), line: Array.from({ length: 33 }, (_, j) => bez(a, c, b, j / 32)) };
    });
  }, [legs, chain, myIdx, hotFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  // 기존(위성 지도)과 같은 추정 규칙
  let pos: P | null = null, head = 0, say = "이 시각엔 운항 기록이 없어요";
  routes.forEach((r, i) => {
    if (!r) return;
    const { l, a, b, c } = r, me = l === cur, ta = mins(l.dep_actual_at), tb = mins(l.arr_actual_at), next = legs[i + 1];
    // 비행 중인데 도착 기록이 아직 없으면(실시간 위치도 끊김) 예정 비행시간만큼 뒤를 도착으로 보고 선 위에 그린다
    const sa = mins(l.arr_sched_at), sd = mins(l.dep_sched_at);
    const tbFly = tb ?? (ta != null && sa != null && sd != null ? ta + (sa - sd) : null);
    if (ta != null && tbFly != null && tNow >= ta && tNow < tbFly) { // 도착 시각 그 분부터는 '도착'
      const u = (tNow - ta) / (tbFly - ta);
      pos = bez(a, c, b, u); head = bearing(pos, bez(a, c, b, Math.min(1, u + 0.02)));
      say = me ? `${ko(l.arr_airport)}로 날아가는 중` : `${ko(l.dep_airport)}에서 ${ko(l.arr_airport)}로 오는 중${l.arr_actual_at ? ` · ${hm(l.arr_actual_at)} 도착` : ""}`;
    } else if (tb != null && tNow >= tb && (!next || tNow < (mins(next.dep_actual_at || next.dep_sched_at) ?? 0))) {
      pos = b; head = bearing(c, b);
      say = me ? `${ko(l.arr_airport)}에 도착` : `${ko(l.arr_airport)}에 도착해 출발 준비 중`;
    } else if (i === 0 && ta != null && tNow < ta) {
      pos = a; head = bearing(a, c);
      say = `아직 ${ko(l.dep_airport)}에 있어요`;
    }
  });
  // 실시간 모드: 시각표 위치 대신 관측 위치만(없거나 만료면 핀 없음). 연결 후보는 툴팁에 표시, 마지막 관측은 흐린 핀,
  // 추정 위치(rev25)는 점선 테두리 + '추정' 배지(마지막 실측 시각 기준). 관측↔추정이 바뀌어도 같은 핀(좌표·표시만 바뀜)
  const lp = live?.position ?? null;
  const est = lp?.estimate ?? null;
  const seen = lp?.observedAt ? kstHm(lp.observedAt) : "";
  const p = live ? (lp ? ([lp.lon, lp.lat] as P) : null) : (pos as P | null);
  const estNote = est ? `${kstHm(est.basisObservedAt)} 실측 기준${est.uncertaintyNm != null ? ` · 오차 약 ${Math.round(est.uncertaintyNm * 10) / 10}해리` : ""}` : "";
  const via = live?.via ? `앞 편 ${live.via} · ` : "";
  const pinTip = !lp ? "" : est ? `${via}추정 위치 · ${estNote}` : !lp.current ? `마지막 관측 위치 · ${seen} (지금 위치 아님)`
    : lp.status === "OBSERVED_LINK_CANDIDATE" ? `${via}실시간 관측 위치 · ${seen} · 운항편 연결 후보` : `${via}실시간 관측 위치 · ${seen}`;
  if (live) say = via + (lp ? (est ? "추정 위치 (마지막 실측 기준)" : lp.current ? (lp.status === "OBSERVED_LINK_CANDIDATE" ? "실시간 관측 위치 (연결 후보)" : "실시간 관측 위치") : "마지막 관측 위치 (지금 위치 아님)") : "실시간 위치 확인 전");

  // 관측 위치엔 진행 방향 값이 없어서, 실시간 핀은 도착 공항 쪽을 보게 한다(위쪽 고정이면 남쪽으로 가는 편이 거꾸로 보임)
  // 앞 편 위치를 보여 줄 때(via)는 그 편이 내 출발 공항으로 오는 중이라 내 출발 공항 쪽
  const dest = at(live?.via ? cur.dep_airport : cur.arr_airport);
  const liveHead = lp && dest ? bearing([lp.lon, lp.lat], dest) : 0;
  const pal = dark ? TONE.dark : TONE.light;
  const lons = routes.flatMap((r) => (r ? [r.a[0], r.b[0]] : [])), lats = routes.flatMap((r) => (r ? [r.a[1], r.b[1]] : []));
  const bounds: [P, P] = [[Math.min(...lons) - 0.8, Math.min(...lats) - 0.6], [Math.max(...lons) + 0.8, Math.max(...lats) + 0.6]];
  const geo = {
    type: "FeatureCollection" as const,
    features: routes.filter(Boolean).map((r) => ({ type: "Feature" as const, properties: { me: r!.l === cur ? 1 : 0, color: pal[r!.tone as keyof typeof pal], op: r!.hot ? 1 : r!.after ? 0.25 : 0.5 }, geometry: { type: "LineString" as const, coordinates: r!.line } })),
  };
  const hops = chain && myIdx >= 0 ? myIdx - hotFrom : 0;

  return (
    <div className={fill ? "flex flex-1 flex-col" : ""}>
      {/* fill: 옆 전광판과 세로 높이를 맞춘다(넓은 화면). 좁은 화면은 그대로 70vh */}
      <div className={`relative h-[70vh] min-h-[460px] overflow-hidden rounded-[8px] border border-line ${fill ? "xl:h-auto xl:flex-1" : ""}`}>
        <MapGL key={`${cur.flight_no}-${cur.flight_date}`} initialViewState={{ bounds, fitBoundsOptions: { padding: 30 } }} mapStyle={dark ? STYLE.dark : STYLE.light}
          attributionControl={false} dragRotate={false} scrollZoom={false} style={{ width: "100%", height: "100%" }}>
          <AttributionControl compact position="bottom-right" />
          <NavigationControl position="top-right" showCompass={false} />
          <Source id="routes" type="geojson" data={geo}>
            {chain ? [
                <Layer key="h" id="route-me-halo" type="line" filter={["==", ["get", "me"], 1]} paint={{ "line-color": "#2563eb", "line-width": 9, "line-opacity": 0.2 }} layout={{ "line-cap": "round" }} />,
                <Layer key="a" id="route-all" type="line" paint={{ "line-color": ["get", "color"], "line-width": ["case", ["==", ["get", "me"], 1], 4, 2.5], "line-opacity": ["get", "op"] }} layout={{ "line-cap": "round" }} />,
            ] : [
                <Layer key="p" id="route-prev" type="line" filter={["==", ["get", "me"], 0]} paint={{ "line-color": dark ? "#e4e4e7" : "#52525b", "line-width": 2, "line-dasharray": [2, 2] }} />,
                <Layer key="m" id="route-me" type="line" filter={["==", ["get", "me"], 1]} paint={{ "line-color": "#2563eb", "line-width": 3 }} layout={{ "line-cap": "round" }} />,
            ]}
          </Source>
          {Object.entries(AP).map(([c, a]) => (
            <Marker key={c} longitude={a.lon} latitude={a.lat} anchor="left" onClick={(e) => { e.originalEvent.stopPropagation(); if (c === cur.dep_airport || c === cur.arr_airport) setOpen(true); }}>
              <div className={`flex items-center gap-1 ${c === cur.dep_airport || c === cur.arr_airport ? "cursor-pointer" : ""}`}>
                <span className="size-2 rounded-full bg-ink ring-2 ring-surface" />
                <span className="text-small font-semibold text-ink [text-shadow:0_0_3px_var(--surface)]">{a.ko}</span>
              </div>
            </Marker>
          ))}
          {chain && routes.map((r) => r && (
            <Marker key={r.l.flight_no + r.l.dep_sched_at} longitude={r.mid[0]} latitude={r.mid[1]} anchor="center">
              <span title={`${r.l.flight_no} ${hm(r.l.dep_sched_at)}`} className={`num grid size-6 place-items-center rounded-full border-2 text-small font-bold shadow-sm ${r.l === cur ? "border-accent bg-accent text-accent-ink" : r.hot ? "bg-surface text-ink" : "bg-surface text-ink-3"} ${r.hot ? "" : r.after ? "opacity-40" : "opacity-70"}`}
                style={r.l === cur ? undefined : { borderColor: pal[r.tone as keyof typeof pal] }}>{r.i + 1}</span>
            </Marker>
          ))}
          {p && (
            <Marker longitude={p[0]} latitude={p[1]} anchor="center" rotation={live ? liveHead : head} rotationAlignment="map" onClick={(e) => { e.originalEvent.stopPropagation(); setOpen(true); }}>
              <button aria-label={pinTip ? `탑승권 열기 · ${pinTip}` : "탑승권 열기"} title={pinTip || undefined}
                className={`grid size-11 cursor-pointer touch-manipulation place-items-center rounded-full transition hover:scale-125 ${(lp && !lp.current) || (guess && !lp) ? "opacity-40 grayscale" : ""} ${est ? "border-2 border-dashed border-accent bg-surface/60" : ""}`}><PlaneIcon size={30} /></button>
            </Marker>
          )}
        </MapGL>
        {/* 지도 위 오버레이: 지금 시각·상태 + 탑승권 패널 */}
        <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-70px)] rounded-[6px] border border-line bg-surface/90 px-3 py-1.5 text-body backdrop-blur-sm">
          {live && est
            ? <span className="mb-1 block w-fit rounded-full border border-dashed border-accent bg-surface px-2 py-0.5 text-small font-semibold text-accent">{via}추정 위치 · {estNote}</span>
            : live && lp && lp.current
            ? <span className="mb-1 block w-fit rounded-full bg-accent px-2 py-0.5 text-small font-semibold text-accent-ink">{via ? `${via}실시간 위치` : "실시간 운항"} (관측 시각 {seen})</span>
            : live && lp
            ? <span className="mb-1 block w-fit rounded-full bg-sign px-2 py-0.5 text-small font-semibold text-sign-2">마지막 관측 {seen} · 지금 위치 아님</span>
            : <span className="mb-1 block w-fit rounded-full bg-sign px-2 py-0.5 text-small font-semibold text-board-accent">{live ? "실시간 위치 확인 전" : why === "landed" ? `도착함 · ${clock(mins(cur.arr_actual_at) ?? t1)} ${ko(cur.arr_airport)}` : why === "before" ? (!prevLeg ? `출발 전 · ${ko(cur.dep_airport)}에서 대기` : prevLeg.arr_actual_at ? `앞 편 도착 · ${ko(cur.dep_airport)}에서 대기` : "앞 편 운항 중 · 시각표로 그린 위치") : noPos ? "실시간 위치 없음 · 시각표로 그린 위치" : "운항 시각 재생"}</span>}
          {!live && <span className="num font-semibold">{clock(Math.round(tNow))}</span>} <span className="text-ink-2">{say}</span>
          {pass && !open && <span className="block text-small text-ink-3">비행기를 누르면 탑승권</span>}
        </div>
        {pass && open && (
          <div className="absolute inset-x-3 bottom-3 top-3 z-10 overflow-y-auto sm:right-auto sm:w-[360px]">{pass(() => setOpen(false))}</div>
        )}
      </div>
      {!live && (
        <div className="mt-2">
          <div className="flex items-center gap-3 text-small text-ink-3">
            <button
              type="button"
              onClick={play}
              aria-label={playing ? "일시 정지" : tNow >= t1 ? "처음부터 다시 재생" : "재생"}
              title={playing ? "일시 정지" : tNow >= t1 ? "처음부터 다시 재생" : "재생"}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-bg hover:opacity-85 md:h-9 md:w-9"
            >
              {playing ? (
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" /></svg>
              ) : tNow >= t1 ? (
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M12.5 1.5v3.5H9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              ) : (
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.2v11.6a.8.8 0 0 0 1.2.7l9-5.8a.8.8 0 0 0 0-1.4l-9-5.8A.8.8 0 0 0 4 2.2z" fill="currentColor" /></svg>
              )}
            </button>
            <span className="num">{clock(t0)}</span>
            <input
              type="range"
              min={t0}
              max={t1}
              step={1}
              value={Math.round(tNow)}
              onChange={(e) => { setPlaying(false); setT(+e.target.value); }}
              aria-label="시각 바꿔 보기"
              className="h-11 min-w-0 flex-1 touch-pan-y md:h-auto"
            />
            <span className="num">{clock(t1)}</span>
          </div>
          <p className="mt-1 text-small text-ink-3">막대를 밀면 다른 시각을 볼 수 있어요</p>
        </div>
      )}
      {chain && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-ink-3">
          <span className="font-medium text-ink-2">연쇄 지연 · {hops ? `내 비행기까지 ${hops}번 넘어옴` : myIdx > 0 && chain?.[myIdx]?.availMin == null ? "앞 편 도착 기록 없음" : "내 비행기까지 넘어온 지연 없음"}</span>
          <span className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded-full" style={{ background: pal.ok }} />제때</span>
          <span className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded-full" style={{ background: pal.warn }} />15~45분 늦음</span>
          <span className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded-full" style={{ background: pal.bad }} />45분 넘게 늦음</span>
          <span className="flex items-center gap-1.5"><span className="h-[5px] w-5 rounded-full bg-accent" />내 비행기</span>
          <span className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded-full" style={{ background: pal.none, opacity: 0.6 }} />내 지연과 상관없는 편</span>
          <span>숫자 = 오늘 비행 순서</span>
        </div>
      )}
    </div>
  );
}
