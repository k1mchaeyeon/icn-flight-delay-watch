"use client";

// 공통 컴포넌트: 같은 높이(32px)·같은 라운드(6/8)·테두리 1px. 색은 토큰만 쓴다
import { useEffect, useState, type ReactNode } from "react";
import { AIR_CODE } from "@/lib/words";
import { airlineName } from "@/lib/airlineMerge";
import { asset } from "@/lib/snap";

// 카드 = 흰 바탕 + 제목 한 줄. 장식(색 막대·영어 부제) 없이 제목과 내용 사이 여백으로 나눈다
export function Card({ title, right, children, className = "", bodyClass = "" }: { title?: ReactNode; en?: string; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`lift min-w-0 overflow-hidden rounded-[16px] bg-surface ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-5 text-ink md:px-6">
          <h2 className="sf min-w-0 text-sub leading-tight [text-wrap:balance]">{title}</h2>
          {right && <div className="flex flex-none items-center gap-2 text-small text-ink-2">{right}</div>}
        </header>
      )}
      <div className={`p-5 md:px-6 ${title || right ? "pt-4" : ""} ${bodyClass}`}>{children}</div>
    </section>
  );
}

/** 질문 한 줄 + 답(20px). 페이지마다 맨 위에 하나 */
export function Answer({ q, children, sub }: { q: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body text-ink-2">{q}</p>
      <p className="text-title font-semibold leading-snug text-ink [text-wrap:balance]">{children}</p>
      {sub && <p className="text-body text-ink-2">{sub}</p>}
    </div>
  );
}

export function KpiTile({ label, value, unit, note, tone }: { label: string; value: string; unit?: string; note?: string; tone?: Tone }) {
  return (
    <div className="lift flex min-w-0 flex-col gap-2 rounded-[16px] bg-surface px-5 py-5">
      <span className="text-body text-ink-2">{label}</span>
      {/* 좁은 칸(모바일 2열)에서 '163,097 편'이 칸 밖으로 나가지 않게: 숫자 작게 + 단위는 줄바꿈 허용 */}
      <span className={`num dot flex flex-wrap items-baseline gap-x-1 text-head leading-none  ${tone ? TONE_TEXT[tone] : "text-ink"}`}>
        {value}
        {unit && <small className="text-body font-normal text-ink-2">{unit}</small>}
      </span>
      {note && <span className="break-keep text-cap text-ink-3">{note}</span>}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad";
const TONE_TEXT: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
const TONE_DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" };

/** 상태 배지: 점 + 글자 (색만으로 구분하지 않는다) */
export function Badge({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-line bg-surface px-2.5 text-small text-ink">
      {tone && <i className={`size-1.5 rounded-full ${TONE_DOT[tone]}`} />}
      {children}
    </span>
  );
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-body font-medium text-ink">
      <span className="sr-only md:not-sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className="h-11 cursor-pointer rounded-[4px] border border-line-strong bg-surface px-4 text-body text-ink">
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
}

export function TextInput({ label, value, onChange, list, placeholder }: { label: string; value: string; onChange: (v: string) => void; list?: string; placeholder?: string }) {
  return (
    <label className="flex items-center gap-2 text-body font-medium text-ink">
      <span className="sr-only md:not-sr-only">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} list={list} placeholder={placeholder} aria-label={label} autoComplete="off"
        className="flap h-11 w-40 rounded-[4px] border border-line-strong bg-surface px-4 text-sub uppercase text-ink placeholder:font-sans placeholder:text-[15px] placeholder:font-normal placeholder:normal-case placeholder:text-ink-3 focus:border-ink md:w-44" />
    </label>
  );
}

export function DateInput({ label, value, min, max, onChange }: { label: string; value: string; min: string; max: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-body font-medium text-ink">
      <span className="sr-only md:not-sr-only">{label}</span>
      <input type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className="num h-11 rounded-[4px] border border-line-strong bg-surface px-4 text-body text-ink focus:border-ink" />
    </label>
  );
}

export function Button({ children, onClick, active }: { children: ReactNode; onClick?: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`btn h-11 border px-5 transition-[color,background-color,border-color,transform] ${active ? "border-accent bg-accent text-accent-ink" : "border-accent bg-surface text-accent hover:bg-accent-soft"}`}>
      {children}
    </button>
  );
}

/** 표: 머리글 12px 회색, 행 36px, 숫자 오른쪽 정렬 */
export type Col<T> = { key: string; label: string; align?: "left" | "right"; width?: string; wide?: boolean; render: (row: T) => ReactNode };
export function Table<T>({ cols, rows, rowKey, onRow, selected }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRow?: (r: T) => void; selected?: (r: T) => boolean }) {
  return (
    <div className="-mx-5 -my-5 overflow-x-auto">
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line">
            {cols.map((c) => (
              <th key={c.key} style={{ width: c.width }} className={`${c.wide ? "hidden sm:table-cell" : ""} h-11 whitespace-nowrap px-5 text-small font-medium text-ink-2 ${c.align === "right" ? "text-right" : "text-left"}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined}
              className={`h-14 border-b border-line last:border-b-0 ${onRow ? "cursor-pointer hover:bg-subtle" : ""} ${selected?.(r) ? "bg-accent-soft" : ""}`}>
              {cols.map((c) => (
                <td key={c.key} className={`${c.wide ? "hidden sm:table-cell" : ""} num whitespace-nowrap px-5 ${c.align === "right" ? "text-right" : "text-left"}`}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 항공사: 투명 PNG 로고(어두운 로고는 다크 모드에서 밝게) + 이름 */
const LOGOS = new Set(["KE", "7C", "LJ", "TW", "BX", "RS", "ZE", "RF", "WE", "XU"]);
const DARK = new Set(["BX", "KE", "RF", "WE", "XU", "ZE"]);
export function Airline({ name: raw, showName = true }: { name: string; showName?: boolean }) {
  const name = airlineName(raw);
  const code = AIR_CODE[name];
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="inline-flex h-6 w-16 flex-none items-center">
        {code && LOGOS.has(code) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset(`/logos/${code}.png`)} alt="" className={`max-h-full max-w-full ${DARK.has(code) ? "dark:brightness-0 dark:invert-[.9]" : ""}`} />
        ) : (
          <span className="num text-small font-semibold text-ink-2">{code ?? name.slice(0, 2)}</span>
        )}
      </span>
      {showName && <span className="truncate">{name}</span>}
    </span>
  );
}

/** 가는 막대(표 안의 비율 표시) */
export function Meter({ value, max, tone }: { value: number; max: number; tone?: Tone }) {
  return (
    <span className="inline-block h-2 w-28 overflow-hidden rounded-[2px] bg-subtle align-middle">
      <i className={`block h-full ${tone ? TONE_DOT[tone] : "bg-chart-strong"}`} style={{ width: `${Math.min(100, (100 * value) / max)}%` }} />
    </span>
  );
}

/** 그래프 아래 출처 한 줄(작고 옅게): 원천 · 집계 기간 · 지연 기준 · n */
export function Src({ children }: { children: ReactNode }) {
  return <p className="num mt-3 text-cap text-ink-3">{children}</p>;
}

/** 페이지 맨 위: 질문 한 줄 + 큰 숫자 하나 + 답 한 문장 */
export function Hero({ q, value, unit, tone, children }: { q: string; value: string; unit?: string; tone?: Tone; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
      <div className={`num dot text-hero leading-none ${tone ? TONE_TEXT[tone] : "text-ink"}`}>
        {value}<small className="ml-1 font-sans text-title font-medium">{unit}</small>
      </div>
      <div className="min-w-0 pb-1">
        <p className="text-body text-ink-2">{q}</p>
        <p className="text-title font-semibold leading-snug text-ink [text-wrap:balance]">{children}</p>
      </div>
    </div>
  );
}

/** 눈에 띄지 않는 i 아이콘. 마우스를 올리면 설명(축 등)을 보여 준다 */
/** 긴 설명은 접어 두고 '자세히'를 눌러야 펼친다(팀원 피드백 12/10: 글이 너무 많다) */
export function More({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-small text-ink-3 underline underline-offset-4 hover:text-ink">{open ? "접기" : "자세히"}</button>
      {open && <div className="mt-2 flex flex-col gap-1 text-body leading-relaxed text-ink-2">{children}</div>}
    </div>
  );
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      <span tabIndex={0} aria-label="그래프 설명" className="grid size-5 cursor-default place-items-center rounded-full border border-line-strong text-small leading-none text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-ink">i</span>
      <span role="tooltip" className="pointer-events-none absolute right-0 top-6 z-20 hidden w-64 rounded-[6px] border border-line bg-surface px-3 py-2 text-small leading-5 text-ink-2 group-focus-within:block group-hover:block">{children}</span>
    </span>
  );
}

/** 항공사 로고 크게(로고가 없으면 코드 원형 배지) */
export function AirlineLogo({ name: raw, className = "h-12" }: { name: string; className?: string }) {
  const name = airlineName(raw);
  const code = AIR_CODE[name];
  if (!code || !LOGOS.has(code)) return <span className={`num grid aspect-square place-items-center rounded-full bg-subtle text-sub font-bold text-ink-2 ${className}`}>{code ?? name.slice(0, 2)}</span>;
  return (
    <span className={`flex w-full min-w-0 items-center justify-center overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(`/logos/${code}.png`)} alt={name} className={`block h-auto max-h-full w-auto max-w-full object-contain ${DARK.has(code) ? "dark:brightness-0 dark:invert-[.9]" : ""}`} />
    </span>
  );
}

const TONE_LIT: Record<Tone, string> = { ok: "text-ok-lit", warn: "text-warn-lit", bad: "text-bad-lit" };
/** 결론 카드 = 출발 전광판 한 줄: 편·시각(위) · 큰 숫자 + 결론 · 이유 · 할 일(노랑 칩) */
export function Verdict({ tone, label, status, value, unit, title, reason, action }: {
  tone?: Tone; label: string; status?: string; value?: string; unit?: string; title: ReactNode; reason?: ReactNode; action?: ReactNode;
}) {
  const lit = tone ? TONE_TEXT[tone] : "text-accent-strong";
  return (
    <section className="lift overflow-hidden rounded-[16px] bg-surface px-6 py-6 text-ink md:px-8 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">{label}</p>
        {status && <span className={`sf flex-none rounded-full bg-subtle px-3 py-1 text-small ${lit}`}>{status}</span>}
      </div>
      <h2 className="sf mt-3 text-head leading-[1.05] [text-wrap:balance]">
        {value && <span className={`num block ${lit}`}>{value}<small className="ml-1 text-[0.55em]">{unit}</small></span>}
        <span className="block text-ink-2">{title}</span>
      </h2>
      {reason && <p className="mt-4 text-sub text-ink-2">{reason}</p>}
      {action && <p className="btn mt-6 inline-flex min-h-11 items-center bg-accent px-6 py-2 text-accent-ink">{action}</p>}
    </section>
  );
}

/** 제목: 500 굵기 · 줄 간격 1. 둘째 줄은 진회색(파랑은 버튼·쉐브론 몫) */
export function Headline({ eyebrow, a, b, lead, right }: { eyebrow?: ReactNode; a: ReactNode; b?: ReactNode; lead?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="sf mt-3 text-head leading-[1.05] [text-wrap:balance]">
          <span className="block text-ink">{a}</span>
          {b && <span className="block text-ink-2">{b}</span>}
        </h2>
        {lead && <p className="mt-4 max-w-[60ch] text-sub leading-[1.4] text-ink-2">{lead}</p>}
      </div>
      {right}
    </div>
  );
}

/** 띠: 장 구분(흰 카드). 위에 라벨 + 제목 */
export function Band({ eyebrow, title, children, white }: { eyebrow?: ReactNode; title?: ReactNode; children: ReactNode; white?: boolean }) {
  return (
    <section className={`lift rounded-[16px] bg-surface px-5 py-6 md:px-8 md:py-8 ${white ? "" : ""}`}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      {title && <h3 className="sf mt-2 text-title leading-[1.05] [text-wrap:balance]">{title}</h3>}
      <div className={eyebrow || title ? "mt-6" : ""}>{children}</div>
    </section>
  );
}

/** 세 칸(요금제 카드 모양): 따로 떨어진 흰 카드 + 그림자. 고른 칸만 파랑 윗선 + 파랑 숫자 + 검정 배지 */
export type Tier = { label: string; value: string; unit?: string; note?: ReactNode; pick?: string; tone?: Tone };
export function Tiers({ items }: { items: Tier[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {items.map((t) => (
        <div key={t.label} className={`lift flex flex-col rounded-[16px] bg-surface p-6 ${t.pick ? "border-t-[3px] border-accent" : ""}`}>
          <span className="flex items-center justify-between gap-2">
            <span className="sf text-sub text-ink">{t.label}</span>
            {t.pick && <span className="rounded-[8px] bg-ink px-2.5 py-1 text-small font-medium text-surface">{t.pick}</span>}
          </span>
          <span className={`num sf mt-4 text-display leading-none  ${t.tone ? TONE_TEXT[t.tone] : t.pick ? "text-accent" : "text-ink"}`}>
            {t.value}{t.unit && <small className="ml-1 text-body font-medium text-ink-2">{t.unit}</small>}
          </span>
          {t.note && <span className="mt-4 border-t border-line pt-3 text-small text-ink-3">{t.note}</span>}
        </div>
      ))}
    </div>
  );
}

/** 제원 줄: 이름 · 값을 가는 선으로 나눈 목록 */
export function Specs({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mt-6 border-t border-line text-small">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
          <dt className="text-ink-3">{k}</dt><dd className="num text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 맨 위 카드: 왼쪽 회색 칸에 큰 숫자 하나(사진 자리), 오른쪽 글. 데스크톱에선 양옆에 파랑 사선(쉐브론) */
export function HeroCard({ stat, statNote, tone, children }: { stat: ReactNode; statNote: ReactNode; tone?: Tone; children: ReactNode }) {
  return (
    <div className="relative">
      <div className="lift grid gap-6 rounded-[16px] bg-surface p-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-8 md:p-8">
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-[16px] bg-subtle px-6 py-8 text-center">
          <span className={`sf num text-hero leading-none  ${tone ? TONE_TEXT[tone] : "text-ink"}`}>{stat}</span>
          <span className="mt-3 text-body text-ink-3">{statNote}</span>
        </div>
        <div className="min-w-0 self-center">{children}</div>
      </div>
    </div>
  );
}

/**
 * 자세히 보기: 첫 화면엔 핵심만 두고 나머지는 알약 탭 한 줄로 접는다(12/10 디자인 피드백 "토스처럼").
 * 탭을 누르면 그 내용만 아래에 펼치고, 같은 탭을 다시 누르면 접는다. 주소 #id 로 들어오면 그 탭을 연다
 */
export type Detail = { id: string; label: string; body: ReactNode };
export function DetailTabs({ items, label = "자세히 보기" }: { items: Detail[]; label?: string }) {
  const [cur, setCur] = useState<string | null>(null);
  const ids = items.map((t) => t.id).join(",");
  useEffect(() => {
    const open = () => { const h = window.location.hash.slice(1); if (ids.split(",").includes(h)) setCur(h); };
    open(); window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [ids]);
  const on = items.find((t) => t.id === cur);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-small font-semibold text-ink-3">{label}</span>
        {items.map((t) => (
          <button key={t.id} type="button" aria-expanded={cur === t.id} onClick={() => setCur((c) => (c === t.id ? null : t.id))}
            className={`h-10 rounded-full px-4 text-small font-medium ${cur === t.id ? "bg-accent text-accent-ink" : "bg-surface text-ink-2 shadow-[var(--lift)] hover:text-ink"}`}>{t.label}</button>
        ))}
      </div>
      {on && <div id={on.id} className="scroll-mt-20">{on.body}</div>}
    </div>
  );
}
