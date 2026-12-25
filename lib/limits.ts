import { hasKv, kv } from "./store";

const memory = new Map<string, { n: number; until: number }>();

async function bump(key: string, seconds: number): Promise<number> {
  if (hasKv) {
    try {
      const n = Number(await kv("INCR", key));
      if (n === 1) await kv("EXPIRE", key, seconds);
      return n;
    } catch { /* use memory */ }
  }
  const t = Date.now();
  const x = memory.get(key);
  if (!x || x.until < t) { memory.set(key, { n: 1, until: t + seconds * 1000 }); return 1; }
  return ++x.n;
}

/** Protects the model key on a public demo. Without storage the counts are per server, so set a spend limit too. */
export async function allow(ip: string): Promise<string | null> {
  const perHour = Number(process.env.RUNS_PER_HOUR ?? 8);
  const perDay = Number(process.env.RUNS_PER_DAY ?? 60);
  if ((await bump(`ip:${ip}:${new Date().toISOString().slice(0, 13)}`, 3600)) > perHour) return "You have started a lot of guides this hour. Please try again later.";
  if ((await bump(`day:${new Date().toISOString().slice(0, 10)}`, 86400)) > perDay) return "This demo has reached its limit for today. The checked guides still work.";
  return null;
}
