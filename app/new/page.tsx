import type { Metadata } from "next";
import { LiveRun } from "@/components/LiveRun";
import { library } from "@/lib/guides";
import { pickLlm } from "@/lib/agent/llm";

export const metadata: Metadata = { title: "Research an app", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ app?: string; again?: string }> }) {
  const q = await searchParams;
  const app = (q.app ?? "").slice(0, 80);
  return <LiveRun key={app} app={app} again={q.again === "1"} known={library.map((g) => g.slug)} needsKey={!pickLlm()} />;
}
