"use client";

// 막대그래프 하나로 두 차트(시간대별 지연률, 월별 결항률)를 그린다.
// 회색 막대 + 강조는 의미 있는 1~2개(제일 덜/제일 많이), y축 눈금·범례·마우스 올리면 수치
import { useEffect, useRef, useState, type ReactNode } from "react";

export type Bar = { key: string | number; label: string; value: number; tip: string; tone?: "ok" | "bad" | "accent"; sub?: string; icon?: WxIcon };
export type WxIcon = "wind" | "snow" | "typhoon" | "fog" | "rain" | "storm";

const FILL = { ok: "var(--ok)", bad: "var(--bad)", accent: "var(--accent-strong)" } as const;

export function BarChart({ bars, unit = "%", height = 280, tickEvery: tickEveryIn = 1, legend, showValues = false, max: maxIn }: {
  bars: Bar[]; unit?: string; height?: number; tickEvery?: number; legend?: { tone: keyof typeof FILL; label: string }[];
  /** 막대 위에 값 표시 */ showValues?: boolean; /** y축 최댓값 고정(예: 100%) */ max?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // 그려지는 실제 폭을 재서 viewBox에 쓴다(글자가 화면 크기 따라 커지거나 작아지지 않게)
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hasSub = bars.some((b) => b.sub);
  const hasIcon = bars.some((b) => b.icon);
  const H = height, pl = 48, pr = 8, pt = (showValues ? 22 : 12) + (hasIcon ? 30 : 0), pb = hasSub ? 48 : 32;
  const raw = Math.max(...bars.map((b) => b.value), 0);
  const step = niceStep(raw / 4);
  const max = maxIn ?? Math.max(step, Math.ceil(raw / step) * step);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const bw = (W - pl - pr) / Math.max(1, bars.length);
  const tickEvery = bw < 34 ? Math.max(tickEveryIn, Math.ceil(34 / bw)) : tickEveryIn;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const fmt = (v: number) => (step < 1 ? v.toFixed(1) : String(Math.round(v)));
  const fmtV = (v: number) => String(Math.round(v));
  return (
    <div className="relative" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={bars.map((b) => b.tip).join(", ")}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={pl - 8} y={y(t) + 4} textAnchor="end" fontSize={13} fill="var(--ink-3)" className="num">{fmt(t)}{unit}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = pl + i * bw + bw * 0.2, w = bw * 0.6, top = y(b.value);
          const fill = b.tone ? FILL[b.tone] : hover === i ? "var(--chart-strong)" : "var(--chart)";
          return (
            <g key={b.key} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={pl + i * bw} y={pt} width={bw} height={H - pt - pb} fill="transparent" />
              <path d={roundTop(x, top, w, H - pb - top, Math.min(3, w / 2))} fill={fill} />
              {i % tickEvery === 0 && <text x={x + w / 2} y={hasSub ? H - 26 : H - 10} textAnchor="middle" fontSize={13} fill="var(--ink-3)">{b.label}</text>}
              {b.sub && <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--ink-3)" className="num">{b.sub}</text>}
              {b.icon && <WxGlyph kind={b.icon} x={x + w / 2} y={top - (showValues ? 22 : 6) - 14} />}
              {showValues && <text x={x + w / 2} y={top - 6} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--ink)" className="num">{fmtV(b.value)}{unit}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-1 rounded-[6px] border border-line bg-surface px-2 py-1 text-small text-ink shadow-none"
          style={{ left: `${((pl + (hover + 0.5) * bw) / W) * 100}%`, transform: "translateX(-50%)" }}>
          {bars[hover].tip}
        </div>
      )}
      {legend && (
        <div className="mt-2 flex flex-wrap gap-4 text-small text-ink-2">
          {legend.map((l) => <span key={l.label} className="inline-flex items-center gap-1.5"><i className="size-2 rounded-[2px]" style={{ background: FILL[l.tone] }} />{l.label}</span>)}
        </div>
      )}
    </div>
  );
}

function niceStep(x: number) {
  if (x <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const n = x / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// 위쪽 모서리만 둥근 막대(바닥은 기준선에 붙인다)
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

// 날씨 아이콘: 막대 위에 그 달의 주된 날씨 결항 원인. 선 아이콘이 작고 흐려 알아보기 어렵다는 의견(12/10)으로 그림 문자 20px로 바꿈
export const WX_EMOJI: Record<WxIcon, string> = { wind: "💨", snow: "❄️", typhoon: "🌀", fog: "🌫️", rain: "🌧️", storm: "⛈️" };
function WxGlyph({ kind, x, y }: { kind: WxIcon; x: number; y: number }) {
  return <text x={x} y={y + 7} textAnchor="middle" fontSize={20}>{WX_EMOJI[kind]}</text>;
}

/** 도넛(QuickSight Donut chart): 가장 큰 조각만 빨강, 나머지는 회색 단계, '확인 안 됨'은 옅게. 가운데 = 가장 큰 조각 비율 */
export function Donut({ parts, center, size = 168 }: { parts: { key: string; label: ReactNode; value: number; muted?: boolean }[]; center?: ReactNode; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = 40, C = 2 * Math.PI * r;
  const greys = [1, 0.62, 0.38, 0.22];
  let g = 0, acc = 0;
  const segs = parts.map((p, i) => {
    const color = p.muted ? "var(--chart)" : i === 0 ? "var(--bad)" : "var(--ink-3)";
    const opacity = p.muted || i === 0 ? 1 : greys[Math.min(g++, greys.length - 1)];
    const len = (p.value / total) * C, off = acc; acc += len;
    return { ...p, color, opacity, len, off, pct: Math.round((100 * p.value) / total) };
  });
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative flex-none" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90" role="img" aria-label={segs.map((s) => `${typeof s.label === "string" ? s.label : s.key} ${s.pct}%`).join(", ")}>
          {segs.map((s) => <circle key={s.key} cx="50" cy="50" r={r} fill="none" stroke={s.color} strokeOpacity={s.opacity} strokeWidth="16" strokeDasharray={`${Math.max(0, s.len - 0.6)} ${C}`} strokeDashoffset={-s.off}><title>{`${s.pct}%`}</title></circle>)}
        </svg>
        {center && <div className="absolute inset-0 grid place-items-center text-center">{center}</div>}
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-2 text-body">
        {segs.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <i className="size-3 flex-none rounded-[3px]" style={{ background: s.color, opacity: s.opacity }} />
            <span className={`min-w-0 flex-1 truncate ${i === 0 && !s.muted ? "font-semibold text-ink" : s.muted ? "text-ink-3" : "text-ink-2"}`}>{s.label}</span>
            <span className="num text-ink-2">{s.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
