"use client";

// 공통 컴포넌트: 같은 높이(32px)·같은 라운드(6/8)·테두리 1px. 색은 토큰만 쓴다
import type { ReactNode } from "react";
import { AIR_CODE } from "@/lib/words";
import { asset } from "@/lib/snap";

// 카드 = 흰 바탕 + 제목 한 줄. 장식(색 막대·영어 부제) 없이 제목과 내용 사이 여백으로 나눈다
export function Card({ title, right, children, className = "" }: { title?: ReactNode; en?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-[12px] border border-line bg-surface ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-5 text-ink md:px-6">
          <h2 className="min-w-0 text-[17px] font-semibold leading-snug tracking-[-0.01em] [text-wrap:balance]">{title}</h2>
          {right && <div className="flex flex-none items-center gap-2 text-[13px] text-ink-2">{right}</div>}
        </header>
      )}
      <div className={`p-5 md:px-6 ${title || right ? "pt-4" : ""}`}>{children}</div>
    </section>
  );
}

/** 질문 한 줄 + 답(20px). 페이지마다 맨 위에 하나 */
export function Answer({ q, children, sub }: { q: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px] text-ink-2">{q}</p>
      <p className="text-2xl font-semibold leading-snug tracking-[-0.01em] text-ink [text-wrap:balance]">{children}</p>
      {sub && <p className="text-[15px] text-ink-2">{sub}</p>}
    </div>
  );
}

export function KpiTile({ label, value, unit, note, tone }: { label: string; value: string; unit?: string; note?: string; tone?: Tone }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-[12px] border border-line bg-surface px-5 py-4">
      <span className="text-[15px] text-ink-2">{label}</span>
      <span className={`num text-[34px] font-bold leading-none tracking-[-0.02em] ${tone ? TONE_TEXT[tone] : "text-ink"}`}>
        {value}
        {unit && <small className="ml-1 text-base font-normal text-ink-2">{unit}</small>}
      </span>
      {note && <span className="truncate text-sm text-ink-3">{note}</span>}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad";
const TONE_TEXT: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
const TONE_DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" };

/** 상태 배지: 점 + 글자 (색만으로 구분하지 않는다) */
export function Badge({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-line bg-surface px-2.5 text-sm text-ink">
      {tone && <i className={`size-1.5 rounded-full ${TONE_DOT[tone]}`} />}
      {children}
    </span>
  );
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className="h-11 cursor-pointer rounded-[8px] md:h-9 border border-line-strong bg-surface px-2.5 text-[15px] text-ink">
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
}

export function TextInput({ label, value, onChange, list, placeholder }: { label: string; value: string; onChange: (v: string) => void; list?: string; placeholder?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} list={list} placeholder={placeholder} aria-label={label} autoComplete="off"
        className="flap h-11 w-32 rounded-[8px] md:h-9 border border-sign bg-sign px-3 text-[15px] font-bold uppercase text-accent placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-sign-2" />
    </label>
  );
}

export function DateInput({ label, value, min, max, onChange }: { label: string; value: string; min: string; max: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      {label}
      <input type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className="num h-11 rounded-[8px] border border-line-strong bg-surface px-2.5 text-[15px] text-ink md:h-9" />
    </label>
  );
}

export function Button({ children, onClick, active }: { children: ReactNode; onClick?: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`h-11 rounded-[8px] border px-3 text-[15px] transition-[color,background-color,border-color,transform] md:h-8 ${active ? "border-accent bg-accent text-accent-ink" : "border-line-strong bg-surface text-ink hover:bg-subtle"}`}>
      {children}
    </button>
  );
}

/** 표: 머리글 12px 회색, 행 36px, 숫자 오른쪽 정렬 */
export type Col<T> = { key: string; label: string; align?: "left" | "right"; width?: string; wide?: boolean; render: (row: T) => ReactNode };
export function Table<T>({ cols, rows, rowKey, onRow, selected }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRow?: (r: T) => void; selected?: (r: T) => boolean }) {
  return (
    <div className="-mx-5 -my-5 overflow-x-auto">
      <table className="w-full border-collapse text-base">
        <thead>
          <tr className="border-b border-line">
            {cols.map((c) => (
              <th key={c.key} style={{ width: c.width }} className={`${c.wide ? "hidden sm:table-cell" : ""} h-11 whitespace-nowrap px-5 text-sm font-medium text-ink-2 ${c.align === "right" ? "text-right" : "text-left"}`}>{c.label}</th>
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
const LOGOS = new Set(["KE", "OZ", "7C", "LJ", "TW", "BX", "RS", "ZE", "RF", "WE", "XU"]);
const DARK = new Set(["BX", "KE", "OZ", "RF", "WE", "XU", "ZE"]);
export function Airline({ name, showName = true }: { name: string; showName?: boolean }) {
  const code = AIR_CODE[name];
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="inline-flex h-6 w-16 flex-none items-center">
        {code && LOGOS.has(code) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset(`/logos/${code}.png`)} alt="" className={`max-h-full max-w-full ${DARK.has(code) ? "dark:brightness-0 dark:invert-[.9]" : ""}`} />
        ) : (
          <span className="num text-[12px] font-semibold text-ink-2">{code ?? name.slice(0, 2)}</span>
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
  return <p className="num mt-4 text-[12px] leading-4 text-ink-3">{children}</p>;
}

/** 페이지 맨 위: 질문 한 줄 + 큰 숫자 하나 + 답 한 문장 */
export function Hero({ q, value, unit, tone, children }: { q: string; value: string; unit?: string; tone?: Tone; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
      <div className={`num text-[72px] font-semibold leading-none tracking-[-0.03em] ${tone ? TONE_TEXT[tone] : "text-ink"}`}>
        {value}<small className="ml-1 text-2xl font-medium">{unit}</small>
      </div>
      <div className="min-w-0 pb-1">
        <p className="text-[15px] text-ink-2">{q}</p>
        <p className="text-2xl font-semibold leading-snug text-ink [text-wrap:balance]">{children}</p>
      </div>
    </div>
  );
}

/** 눈에 띄지 않는 i 아이콘. 마우스를 올리면 설명(축 등)을 보여 준다 */
export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      <span tabIndex={0} aria-label="그래프 설명" className="grid size-5 cursor-help place-items-center rounded-full border border-line-strong text-[12px] leading-none text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-ink">i</span>
      <span role="tooltip" className="pointer-events-none absolute right-0 top-6 z-20 hidden w-64 rounded-[6px] border border-line bg-surface px-3 py-2 text-sm leading-5 text-ink-2 group-focus-within:block group-hover:block">{children}</span>
    </span>
  );
}

/** 항공사 로고 크게(로고가 없으면 코드 원형 배지) */
export function AirlineLogo({ name, className = "h-12" }: { name: string; className?: string }) {
  const code = AIR_CODE[name];
  if (!code || !LOGOS.has(code)) return <span className={`num grid aspect-square place-items-center rounded-full bg-subtle text-lg font-bold text-ink-2 ${className}`}>{code ?? name.slice(0, 2)}</span>;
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
  const lit = tone ? TONE_LIT[tone] : "text-board-2-ink";
  return (
    <section className="overflow-hidden rounded-[12px] bg-board text-board-ink [&_.text-bad]:text-bad-lit [&_.text-ok]:text-ok-lit [&_.text-warn]:text-warn-lit">

      <div className="flex items-center justify-between gap-3 bg-board-2 px-6 py-2 md:px-8">
        <p className="truncate text-[14px] font-semibold text-board-2-ink">{label}</p>
        {status && <span className={`flex-none text-[13px] font-semibold ${lit}`}>{status}</span>}
      </div>
      <div className="px-6 py-5 md:px-8 md:py-6">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          {value && (
            <span className={`num text-[64px] font-bold leading-none tracking-[-0.03em] md:text-[80px] ${lit}`}>
              {value}<small className="ml-1 font-sans text-2xl font-semibold md:text-3xl">{unit}</small>
            </span>
          )}
          <span className="pb-1 text-[26px] font-bold leading-tight tracking-[-0.02em] md:text-[32px] [text-wrap:balance]">{title}</span>
        </div>
        {reason && <p className="mt-3 text-lg text-board-2-ink">{reason}</p>}
        {action && <p className="mt-5 inline-flex items-center gap-2 rounded-[8px] bg-accent px-4 py-2.5 text-[17px] font-bold text-accent-ink">{action}</p>}
      </div>
    </section>
  );
}
