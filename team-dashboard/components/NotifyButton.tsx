"use client";
// '이 편 알림 받기'(웹 푸시, 로그인 없음). 서버 알림이 꺼져 있으면(/api/notify/config enabled=false) 아무것도 안 그린다
import { useEffect, useState } from "react";

type Cfg = { enabled: boolean; vapidPublicKey?: string };
const b64ToBytes = (s: string) => {
  const raw = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function NotifyButton({ flightNo, date }: { flightNo: string; date: string }) {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "on" | "denied" | "ios" | "unsupported" | "error">("idle");
  const mark = `notify:${date}:${flightNo}`;

  useEffect(() => {
    let alive = true;
    fetch("/api/notify/config").then((r) => (r.ok ? r.json() : { enabled: false })).then((c: Cfg) => alive && setCfg(c)).catch(() => alive && setCfg({ enabled: false }));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!cfg?.enabled) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) setState(isIos() && !standalone() ? "ios" : "unsupported");
    else if (Notification.permission === "denied") setState("denied");
    else setState(localStorage.getItem(mark) ? "on" : "idle");
  }, [cfg, mark]);

  if (!cfg?.enabled) return null;

  async function on() {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(cfg!.vapidPublicKey!) }));
      const r = await fetch("/api/notify/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flightNo, date, subscription: sub.toJSON() }) });
      if (!r.ok) throw new Error(String(r.status));
      localStorage.setItem(mark, "1");
      setState("on");
    } catch (e) {
      console.error("notify subscribe failed", e);
      setState("error");
    }
  }
  async function off() {
    setState("busy");
    const sub = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
    if (sub) await fetch("/api/notify/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flightNo, date, endpoint: sub.endpoint }) });
    localStorage.removeItem(mark);
    setState("idle");
  }

  const note = {
    on: "지연 예상·게이트 변경·결항·출발 2시간 전·출발·도착 때 알려 드려요",
    denied: "알림이 막혀 있어요. 사이트 설정에서 허용해 주세요",
    ios: "아이폰은 공유 → '홈 화면에 추가' 뒤에 켤 수 있어요",
    unsupported: "이 브라우저는 알림을 지원하지 않아요",
    error: "알림을 켜지 못했어요. 잠시 뒤 다시 눌러 주세요",
    idle: "지연 예상·게이트 변경·결항·출발·도착을 이 기기로 알려 드려요",
    busy: "",
  }[state];
  const canToggle = state === "idle" || state === "on" || state === "error" || state === "busy";
  return (
    <div className="flex flex-wrap items-center gap-3">
      {canToggle && (
        <button type="button" disabled={state === "busy"} onClick={state === "on" ? off : on}
          className={`rounded-[6px] border px-4 py-2 text-small font-semibold transition disabled:opacity-50 ${state === "on" ? "border-line bg-surface text-ink" : "border-ink bg-ink text-surface"}`}>
          {state === "on" ? "알림 끄기" : "이 편 알림 받기"}
        </button>
      )}
      {note && <span className="text-small text-ink-3">{note}</span>}
    </div>
  );
}
