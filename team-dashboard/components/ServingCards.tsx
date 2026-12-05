"use client";

// RDS 마트 조회 카드(/api/analysis): 표 대신 막대 + 맨 위 핵심 숫자 하나
import { useEffect, useState } from "react";
import { Card, Src } from "@/components/ui";
import { api } from "@/lib/snap";

type Coverage = { from: string; to: string; days: number };
type Result<T> = { key: string; rows?: T[]; error?: string; partial?: boolean; coverage?: Coverage };

function useRows<T>(url: string, refreshMs?: number) {
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    if (!url) return;
    let request: AbortController | undefined;
    async function refresh() {
      request?.abort();
      const current = new AbortController();
      request = current;
      try {
        const response = await fetch(url, { signal: current.signal });
        const value = await response.json();
        if (!current.signal.aborted) setResult({ key: url, ...value });
      } catch {
        if (!current.signal.aborted) setResult({ key: url, error: "데이터를 불러오지 못했어요." });
      }
    }
    void refresh();
    const timer = refreshMs ? setInterval(refresh, refreshMs) : undefined;
    return () => { request?.abort(); clearInterval(timer); };
  }, [url, refreshMs]);
  return result?.key === url ? result : undefined;
}

// 2026-11-23 → 11/23
const md = (d: string) => d.slice(5).replace("-", "/").replace(/^0/, "").replace("/0", "/");
const period = (c?: Coverage) => (c ? `${md(c.from)}~${md(c.to)} · ${c.days}일` : "최근 30일");
const pct = (v: number) => `${Math.round(v)}%`;

// 비율이 높을수록 진하게. 편수가 적은 줄(30편 미만)은 흐리게
type Tone = "bad" | "warn" | "base";
const tone = (v: number): Tone => (v >= 80 ? "bad" : v >= 40 ? "warn" : "base");
const BAR: Record<Tone, string> = { bad: "bg-bad", warn: "bg-warn", base: "bg-chart-strong" };
const TEXT: Record<Tone, string> = { bad: "text-bad", warn: "text-warn", base: "text-ink" };
const SMALL_N = 30;

function Headline({ value, label, t }: { value: string; label: string; t: Tone }) {
  return (
    <div className="mb-4 flex items-baseline gap-3">
      <span className={`num text-[34px] font-semibold leading-none tracking-[-0.02em] ${TEXT[t]}`}>{value}</span>
      <span className="text-[15px] leading-snug text-ink-2">{label}</span>
    </div>
  );
}

function BarRow({ label, rate, n, of }: { label: string; rate: number; n: number; of: number }) {
  const t = tone(rate), small = of < SMALL_N;
  return (
    <li className={`grid grid-cols-[4.5rem_1fr_2.75rem] items-center gap-3 py-1.5 sm:grid-cols-[4.5rem_1fr_2.75rem_4rem] ${small ? "opacity-60" : ""}`}>
      <span className="truncate text-sm text-ink-2">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-[2px] bg-subtle">
        <i className={`block h-full ${BAR[t]}`} style={{ width: `${Math.min(100, rate)}%` }} />
      </span>
      <span className={`num text-right text-[15px] font-semibold ${TEXT[t]}`}>{pct(rate)}</span>
      <span className="num hidden text-right text-[12px] text-ink-3 sm:block">{n}/{of}편</span>
    </li>
  );
}

function Status({ result, empty }: { result?: { error?: string }; empty: string }) {
  return <p role="status" className="text-sm text-ink-2">{result?.error ?? (result ? empty : "불러오는 중")}</p>;
}

type Rate = { bucket_id: number; eligible_flights: number; delayed_flights: number; delay_rate_pct: number };
const PREV = ["", "제때·일찍", "0~15분", "15~30분", "30~60분", "60분 넘게"];
const TURN = ["", "40분 미만", "40분 이상"];

export function AnalysisCard({ dep, arr, metric = "previous_delay" }: {
  dep: string; arr: string; metric?: "previous_delay" | "turnaround";
}) {
  const turnaround = metric === "turnaround";
  const labels = turnaround ? TURN : PREV;
  const result = useRows<Rate>(api("/api/analysis?" + new URLSearchParams({ dep, arr, metric })));
  const rows = result?.rows ?? [];
  // 핵심 숫자: 앞 편 15분 넘게 늦은 줄 합계 / 준비 40분 미만 줄
  const pick = turnaround ? rows.filter((r) => r.bucket_id === 1) : rows.filter((r) => r.bucket_id >= 3);
  const hn = pick.reduce((s, r) => s + r.delayed_flights, 0), hof = pick.reduce((s, r) => s + r.eligible_flights, 0);
  const hv = hof ? (100 * hn) / hof : 0;
  return (
    <Card title={turnaround ? "준비 시간과 후속편" : "앞 편 지연과 후속편"} right={period(result?.coverage)}>
      {!rows.length ? <Status result={result} empty="이 노선의 집계가 없어요." /> : (
        <>
          {hof > 0 && <Headline value={pct(hv)} t={tone(hv)}
            label={turnaround ? `준비 40분 미만이면 따라 늦음 · ${hn}/${hof}편` : `앞 편이 15분 넘게 늦으면 따라 늦음 · ${hn}/${hof}편`} />}
          <p className="mb-1 text-[12px] text-ink-3">{turnaround ? "예정 준비 시간" : "앞 편 도착"} · 후속편 지연율</p>
          <ul>{rows.map((r) => (
            <BarRow key={r.bucket_id} label={labels[r.bucket_id] ?? ""}
              rate={r.delay_rate_pct} n={r.delayed_flights} of={r.eligible_flights} />
          ))}</ul>
          <Src>RDS 마트 · {dep}→{arr} · 15분 초과 지연</Src>
        </>
      )}
    </Card>
  );
}

const ORIGIN: Record<string, { label: string; color: string }> = {
  propagated: { label: "앞 편 지연이 이어짐", color: "bg-bad" },
  new_origin: { label: "이 편에서 처음 늦음", color: "bg-warn" },
  first_leg: { label: "그날 첫 편", color: "bg-chart-strong" },
  external: { label: "국제선 앞 편", color: "bg-chart" },
  unknown: { label: "분류 미확인", color: "bg-subtle" },
};
const ORDER = ["propagated", "new_origin", "first_leg", "external", "unknown"];

export function DelayOriginCard({ dep, arr }: { dep: string; arr: string }) {
  const result = useRows<{ delay_origin_type: string; delayed_flights: number }>(
    api("/api/analysis?" + new URLSearchParams({ dep, arr, metric: "delay_origin" })),
  );
  const rows = [...(result?.rows ?? [])]
    .map((r) => ({ ...r, key: ORIGIN[r.delay_origin_type] ? r.delay_origin_type : "unknown" }))
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const total = rows.reduce((s, r) => s + r.delayed_flights, 0);
  const prop = rows.find((r) => r.key === "propagated")?.delayed_flights ?? 0;
  return (
    <Card title="지연 시작 유형" right={period(result?.coverage)}>
      {!total ? <Status result={result} empty="이 노선의 지연 분류 집계가 없어요." /> : (
        <>
          <Headline value={pct((100 * prop) / total)} t={tone((100 * prop) / total)} label={`늦은 ${total}편 중 앞 편 지연이 이어짐`} />
          <div className="flex h-3 overflow-hidden rounded-[2px]" role="img" aria-label="지연 시작 유형 비율">
            {rows.map((r) => <i key={r.key} className={`${ORIGIN[r.key].color} block h-full`} style={{ width: `${(100 * r.delayed_flights) / total}%` }} />)}
          </div>
          <ul className="mt-3">{rows.map((r) => (
            <li key={r.key} className="flex items-center gap-2 py-1.5 text-sm">
              <i className={`size-2.5 flex-none rounded-[2px] ${ORIGIN[r.key].color}`} />
              <span className="flex-1 truncate text-ink-2">{ORIGIN[r.key].label}</span>
              <span className="num font-semibold text-ink">{pct((100 * r.delayed_flights) / total)}</span>
              <span className="num w-12 text-right text-[12px] text-ink-3">{r.delayed_flights}편</span>
            </li>
          ))}</ul>
          <Src>RDS 마트 · {dep}→{arr}</Src>
        </>
      )}
    </Card>
  );
}
