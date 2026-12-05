"use client";

// 공항경보 표시: 배지("김포 강풍경보") + 이런 날 지연·결항이 얼마나 늘었는지 한 줄
// 경보 칸이 없거나 비어 있으면(옛 정적 파일 포함) 아무것도 그리지 않는다
import type { Leg } from "@/lib/types";
import { wxAlerts, wxImpact, wxLabels } from "@/lib/weather";
import { Pictogram } from "@/components/Pictogram";

type Ko = (c: string | null) => string;

export function WxBadge({ airport, label }: { airport: string; label: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[6px] border border-warn/40 bg-warn/10 px-2 text-[13px] font-semibold text-warn">
      <Pictogram id="wx" size={14} />
      {airport} {label}경보
    </span>
  );
}

/** 내 비행기 카드용: 배지 줄 + 경보 종류마다 영향 한 줄 */
export function WxNotice({ leg, ko, compact = false }: { leg: Leg; ko: Ko; compact?: boolean }) {
  const alerts = wxAlerts(leg);
  if (!alerts.length) return null;
  const labels = [...new Set(alerts.map((a) => a.label))];
  return (
    <div className={`rounded-[8px] border border-warn/40 bg-surface ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
      <div className="flex flex-wrap gap-1.5">
        {alerts.map((a) => <WxBadge key={a.side + a.label} airport={`${a.side === "dep" ? "출발" : "도착"} ${ko(a.airport)}`} label={a.label} />)}
      </div>
      <ul className={`mt-2 flex flex-col gap-0.5 text-ink-2 ${compact ? "text-[12px]" : "text-sm"}`}>
        {labels.map((l) => <li key={l}><span className="font-semibold text-ink">{l}</span> · {wxImpact(l)}</li>)}
      </ul>
      {!compact && <p className="num mt-2 text-[12px] leading-4 text-ink-3">기상청 공항경보 · 예정 시각에 걸려 있던 경보 · 영향은 국내선 출발편, 같은 공항·같은 달 비교</p>}
    </div>
  );
}

/** 전광판(FIDS) 한 줄용 짧은 표시: 경보 종류만 */
export function WxChip({ leg, ko }: { leg: Leg; ko: Ko }) {
  const alerts = wxAlerts(leg);
  if (!alerts.length) return null;
  const labels = [...new Set(alerts.map((a) => a.label))];
  const title = alerts.map((a) => `${a.side === "dep" ? "출발" : "도착"} ${ko(a.airport)} ${a.label}경보`).join(", ");
  return (
    <span title={title} aria-label={title}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-amber-300/60 px-1 text-[11px] font-bold leading-[16px] text-amber-300">
      <Pictogram id="wx" size={11} />
      {labels[0]}{labels.length > 1 ? ` +${labels.length - 1}` : ""}
    </span>
  );
}

/** 도미노 칸용 한 줄(출발 공항 경보만) */
export function WxLine({ leg, ko }: { leg: Leg; ko: Ko }) {
  const labels = wxLabels(leg.dep_wx_warning);
  if (!labels.length) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-[12px] font-medium text-warn">
      <Pictogram id="wx" size={12} />
      {ko(leg.dep_airport)} {labels.join("·")}경보
    </p>
  );
}
