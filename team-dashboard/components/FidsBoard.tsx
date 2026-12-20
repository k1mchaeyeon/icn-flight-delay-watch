"use client";

// 공항 출발 안내판(FIDS) 모양의 표: 시간 · 변경 · 항공사 · 편명 · 목적지 · 비고
// 실시간 시계·게이트·탑승 상태는 빼고, 회전 테이블 기록(예정·실제 출발, 지연 분)만 쓰도록 줄였다.
import type { Leg } from "@/lib/types";
import { AIR_CODE, hm } from "@/lib/words";
import { airlineName } from "@/lib/airlineMerge";
import { WxChip } from "@/components/WxWarning";

function remark(x: Leg) {
  const d = x.dep_delay_gate_est_min;
  if (x.dep_status && /결항|취소/.test(x.dep_status)) return { ko: "결항", en: "CANCELLED", cls: "text-bad" };
  if (d == null) return { ko: "예정", en: "SCHEDULED", cls: "text-board-2-ink" };
  if (d > 15) return { ko: "지연출발", en: `+${Math.round(d)} MIN`, cls: "text-warn" };
  return { ko: "출발", en: "DEPARTED", cls: "text-ok" };
}

// route: 목적지 대신 "출발 → 도착" 구간을 보여 준다(같은 기체의 하루 일정용)
// 넓은 화면에서 항공사·편명 사이가 벌어지지 않게 항공사 칸은 180px까지만, 남는 폭은 목적지 칸이 가진다
// 줄 크기·글자는 출발 전 전광판(DepartureBoard)과 맞춘다. 모바일은 변경·항공사 칸을 뺀다(편명 앞 두 글자가 항공사)
export function FidsBoard({ rows, ko, mine, route = false }: { rows: Leg[]; ko: (c: string | null) => string; mine?: Leg; route?: boolean }) {
  const cols = "grid-cols-[54px_minmax(76px,1fr)_minmax(0,1fr)_80px] md:grid-cols-[72px_72px_minmax(0,180px)_96px_minmax(0,1fr)_128px]";
  const hideSm = (i: number) => (i === 1 || i === 2 ? "hidden md:block" : "");
  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-board text-board-ink">
      <div className={`grid ${cols} gap-2 bg-board-2 px-4 py-2 text-small font-semibold leading-tight text-board-2-ink md:px-6`}>
        {[["시간", "Time"], ["변경", "Actual"], ["항공사", "Airline"], ["편명", "Flight"], route ? ["구간", "Route"] : ["목적지", "To"], ["비고", "Remarks"]].map(([k, e], i) => (
          <span key={e} className={hideSm(i)}>{k}</span>
        ))}
      </div>
      {rows.map((x, i) => {
        const rm = remark(x), al = airlineName(x.airline_name), code = AIR_CODE[al] ?? x.flight_no.slice(0, 2);
        const changed = x.dep_actual_at && hm(x.dep_actual_at) !== hm(x.dep_sched_at);
        return (
          <div key={x.flight_no + x.dep_sched_at}
            className={`grid ${cols} items-center gap-2 px-4 py-3 text-small font-bold md:px-6 ${i % 2 ? "bg-board-2" : "bg-board"} ${mine && x.flight_no === mine.flight_no && x.dep_sched_at === mine.dep_sched_at ? "relative z-10 outline outline-2 -outline-offset-2 outline-accent" : ""}`}>
            <span className="flap text-sub text-board-ink">{hm(x.dep_sched_at)}</span>
            <span className={`flap hidden text-sub md:block  ${changed ? ((x.dep_delay_gate_est_min ?? 0) > 15 ? "text-warn" : "text-board-ink") : "text-transparent"}`}>{changed ? hm(x.dep_actual_at) : "--:--"}</span>
            <span className="hidden min-w-0 items-center gap-2 md:flex">
              <span className="flex h-[20px] w-8 shrink-0 items-center justify-center rounded-[2px] bg-board-ink/10 text-small font-black">{code}</span>
              <span className="truncate">{al}</span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="flap truncate text-body text-board-ink">{x.flight_no}</span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate">{route ? `${ko(x.dep_airport)} → ${ko(x.arr_airport)}` : ko(x.arr_airport)}</span>
              <WxChip leg={x} ko={ko} />
            </span>
            <span className={`min-w-0 leading-tight ${rm.cls}`}>
              <span className="block truncate">{rm.ko}</span>
              
            </span>
          </div>
        );
      })}
    </div>
  );
}
