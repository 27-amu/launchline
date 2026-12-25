/**
 * Re-check every quote in the library.
 *   npm run verify                     open each source live
 *   npm run verify -- --corpus <dir>   use pages saved earlier (first line is the URL)
 *   add --write to store the new labels
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkAll, pageKey, type Page } from "../lib/verify";
import { Guide, type Guide as G } from "../lib/schema";
import { fetchPage } from "../lib/agent/fetchPage";

const args = process.argv.slice(2);
const corpus = args.includes("--corpus") ? args[args.indexOf("--corpus") + 1] : null;
const write = args.includes("--write");
const dir = join(process.cwd(), "data/guides");

function saved(d: string): Page[] {
  return readdirSync(d).filter((f) => f.endsWith(".txt")).map((f) => {
    const t = readFileSync(join(d, f), "utf8");
    const nl = t.indexOf("\n");
    return { url: t.slice(0, nl).trim(), text: t.slice(nl + 1) };
  });
}

async function pagesFor(g: G): Promise<Page[]> {
  if (corpus) return saved(corpus);
  const urls = [...new Map(g.claims.filter((c) => c.kind === "sourced" && c.evidence)
    .map((c) => [pageKey(c.evidence!.url), c.evidence!.url])).values()];
  const out: Page[] = [];
  for (const u of urls) {
    const r = await fetchPage(u);
    if (r.ok) out.push({ url: u, text: r.text });
    else console.log(`  could not open ${u}: ${r.error}`);
  }
  return out;
}

let bad = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const g = Guide.parse(JSON.parse(readFileSync(join(dir, f), "utf8")));
  const pages = await pagesFor(g);
  const claims = checkAll(g.claims, pages, g.officialDomains, g.probes);
  const lost = claims.filter((c) => c.status === "unmatched");
  bad += lost.length;
  const n = (s: string) => claims.filter((c) => c.status === s).length;
  console.log(`${g.name.padEnd(11)} matched ${n("matched")}  tested ${n("tested")}  second-hand ${n("secondhand")}  estimates ${n("estimate")}  failed ${lost.length}`);
  for (const c of lost) console.log(`   ✗ ${c.id}: ${c.why}\n     "${c.evidence?.quote}" ${c.evidence?.url}`);
  if (write) writeFileSync(join(dir, f), JSON.stringify({ ...g, claims }, null, 1) + "\n");
}
process.exitCode = bad ? 1 : 0;
