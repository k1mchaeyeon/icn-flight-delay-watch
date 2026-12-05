"use client";

// 편명을 고르기 전 지도: 그 시각에 떠 있는 비행기를 전부 띄운다. 비행기를 누르면 탑승권, "이 비행기로 보기"로 내 편을 정한다.
// 위치는 LegMap과 같은 추정(기록된 이륙·착륙 시각 사이를 곡선으로 나눔, 실시간 위치 아님)
import { useEffect, useMemo, useState } from "react";
import MapGL, { AttributionControl, Layer, Marker, NavigationControl, Source } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Airports, Leg } from "@/lib/types";
import { clock, mins } from "@/lib/words";
import { BoardingPass } from "@/components/BoardingPass";
import { bearing, bez, ctrl, PlaneIcon, STYLE, type P } from "@/components/LegMap";

export function FleetMap({ legs, AP, onPick }: { legs: Leg[]; AP: Airports; onPick: (flightNo: string) => void }) {
  const ko = (c: string | null) => (c ? AP[c]?.ko ?? c : "");
  const at = (c: string): P | null => (AP[c] ? [AP[c].lon, AP[c].lat] : null);

  // 이륙·착륙 기록이 둘 다 있는 편만 지도에 올릴 수 있다
  const flying = useMemo(() => legs.flatMap((l) => {
    const a = at(l.dep_airport), b = at(l.arr_airport), ta = mins(l.dep_actual_at), tb = mins(l.arr_actual_at);
    if (!a || !b || ta == null || tb == null || tb <= ta) return [];
    return [{ l, a, b, c: ctrl(a, b), ta, tb }];
  }), [legs]); // eslint-disable-line react-hooks/exhaustive-deps
  const t0 = flying.length ? Math.min(...flying.map((f) => f.ta)) : 6 * 60;
  const t1 = flying.length ? Math.max(...flying.map((f) => f.tb)) : 23 * 60;

  // 처음 시각 = 지금 시각(그날 운항 시간 안으로)
  const [tNow, setT] = useState(() => { const d = new Date(); return Math.min(t1, Math.max(t0, d.getHours() * 60 + d.getMinutes())); });
  const [sel, setSel] = useState<Leg | null>(null);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(m.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  useEffect(() => { setSel(null); }, [legs]);

  const up = flying.filter((f) => tNow >= f.ta && tNow <= f.tb).map((f) => {
    const u = (tNow - f.ta) / (f.tb - f.ta), p = bez(f.a, f.c, f.b, u);
    return { ...f, p, head: bearing(p, bez(f.a, f.c, f.b, Math.min(1, u + 0.02))) };
  });

  const pts = Object.values(AP);
  const bounds: [P, P] = [[Math.min(...pts.map((a) => a.lon)) - 0.6, Math.min(...pts.map((a) => a.lat)) - 0.5], [Math.max(...pts.map((a) => a.lon)) + 0.6, Math.max(...pts.map((a) => a.lat)) + 0.5]];
  const s = sel && flying.find((f) => f.l === sel);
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
                <span className="text-[12px] font-semibold text-ink [text-shadow:0_0_3px_var(--surface)]">{a.ko}</span>
              </div>
            </Marker>
          ))}
          {up.map((f) => (
            <Marker key={f.l.flight_no + f.l.dep_sched_at} longitude={f.p[0]} latitude={f.p[1]} anchor="center" rotation={f.head} rotationAlignment="map"
              onClick={(e) => { e.originalEvent.stopPropagation(); setSel(f.l); }}>
              <button aria-label={`${f.l.flight_no} 탑승권 열기`} className={`cursor-pointer transition hover:scale-125 ${sel === f.l ? "scale-125" : ""}`}><PlaneIcon size={22} /></button>
            </Marker>
          ))}
        </MapGL>
        <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-70px)] rounded-[6px] border border-line bg-surface/90 px-3 py-1.5 text-[15px] backdrop-blur-sm">
          <span className="mb-1 block w-fit rounded-full bg-sign px-2 py-0.5 text-[12px] font-semibold text-accent">과거 운항 재생 (실시간 아님)</span>
          <span className="num font-semibold">{clock(tNow)}</span> <span className="text-ink-2">그 시각 떠 있던 비행기 {up.length}대</span>
          {!sel && <span className="block text-[12px] text-ink-3">비행기를 누르면 탑승권 · 위에 편명을 넣으면 내 비행기만</span>}
        </div>
        {sel && (
          <div className="absolute inset-x-3 bottom-3 top-3 z-10 flex flex-col gap-2 overflow-y-auto sm:right-auto sm:w-[360px]">
            <BoardingPass r={sel} ko={ko} compact onClose={() => setSel(null)} />
            <button onClick={() => onPick(sel.flight_no)} className="rounded-[6px] bg-accent px-3 py-2 text-[15px] font-semibold text-accent-ink hover:opacity-90">
              {sel.flight_no} 내 비행기로 보기
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-3 text-sm text-ink-3">
        <span className="num">{clock(t0)}</span>
        <input type="range" min={t0} max={t1} value={tNow} onChange={(e) => setT(+e.target.value)} aria-label="시각 바꿔 보기" className="h-11 flex-1 md:h-auto" />
        <span className="num">{clock(t1)}</span>
      </div>
    </div>
  );
}
