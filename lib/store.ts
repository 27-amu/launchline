import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Guide } from "./schema";

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const hasKv = Boolean(url && token);
const dir = join(process.cwd(), ".data");
const local = process.env.NODE_ENV !== "production";
const DAYS = 45;

export async function kv(...cmd: (string | number)[]): Promise<any> {
  const r = await fetch(url!, { method: "POST", cache: "no-store", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`storage answered ${r.status}`);
  return (await r.json()).result;
}

/** True if the guide got a short permanent link. If not, the page offers a link that carries the guide inside it. */
export async function saveGuide(g: Guide): Promise<boolean> {
  try {
    if (hasKv) { await kv("SET", `guide:${g.slug}`, JSON.stringify(g), "EX", DAYS * 86400); return true; }
    if (local) { await mkdir(dir, { recursive: true }); await writeFile(join(dir, `${g.slug}.json`), JSON.stringify(g)); return true; }
  } catch { /* fall through to the self-contained link */ }
  return false;
}

export async function loadSaved(slug: string): Promise<Guide | null> {
  if (!/^[a-z0-9-]{1,48}$/.test(slug)) return null;
  try {
    const raw = hasKv ? await kv("GET", `guide:${slug}`) : local ? await readFile(join(dir, `${slug}.json`), "utf8") : null;
    return raw ? Guide.parse(JSON.parse(raw)) : null;
  } catch { return null; }
}
