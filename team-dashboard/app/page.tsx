import { readFile } from "node:fs/promises";
import path from "node:path";
import type { History } from "@/lib/types";
import { Tabs } from "@/components/Tabs";

// 과거 기록 집계는 빌드할 때 읽는다(public/data/history.json, scripts/export_athena.py 가 만든다)
async function loadHistory(): Promise<History> {
  const raw = await readFile(path.join(process.cwd(), "public", "data", "history.json"), "utf8");
  return JSON.parse(raw) as History;
}

// 저장본을 받은 시각(scripts/snapshot.mjs 가 남김)
async function loadSavedAt(): Promise<string> {
  const raw = await readFile(path.join(process.cwd(), "public", "snapshot", "meta.json"), "utf8");
  return (JSON.parse(raw) as { saved_at_kst: string }).saved_at_kst;
}

export default async function Home() {
  return <Tabs h={await loadHistory()} savedAt={await loadSavedAt()} />;
}
