// RDS에서 받은 과거 통계가 화면이 쓰는 모양인지 가볍게 확인한다(안 맞으면 빌드에 넣은 history.json 을 그대로 씀)
import type { History } from "@/lib/types";

const isArr = (x: unknown): x is unknown[] => Array.isArray(x);
const ymd8 = (x: unknown) => typeof x === "string" && /^\d{8}$/.test(x);

export function isHistory(x: unknown): x is History {
  if (!x || typeof x !== "object") return false;
  const h = x as Record<string, unknown>;
  const p = h.period as Record<string, unknown> | undefined;
  if (!p || !ymd8(p.from) || !ymd8(p.to)) return false;
  for (const k of ["routes", "route_hour", "route_airline", "route_flight", "route_cause", "cause_all", "jeju_month", "route_arr_delay"]) {
    if (!isArr(h[k])) return false;
  }
  const routes = h.routes as { dep?: unknown; arr?: unknown }[];
  return routes.length > 0 && routes.every((r) => typeof r.dep === "string" && typeof r.arr === "string");
}
