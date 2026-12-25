/**
 * Draft guides for the apps still missing from the library.
 *   npm run batch -- 5            next five apps on the target list
 *   npm run batch -- "Cal.com"    one app
 * Drafts go to data/drafts. Read one against its sources before you move it to data/guides.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generate } from "../lib/agent/run";
import { pickLlm } from "../lib/agent/llm";
import { pickSearch } from "../lib/agent/search";
import { slugify } from "../lib/schema";
import { tally } from "../lib/grade";

const llm = pickLlm();
if (!llm) { console.error("Add a model key first. See .env.example."); process.exit(1); }
const arg = process.argv[2] ?? "3";
const have = (n: string) => existsSync(`data/guides/${slugify(n)}.json`) || existsSync(`data/drafts/${slugify(n)}.json`);
const todo = /^\d+$/.test(arg) ? (JSON.parse(readFileSync("data/targets.json", "utf8")) as string[]).filter((n) => !have(n)).slice(0, Number(arg)) : [arg];
mkdirSync("data/drafts", { recursive: true });

for (const app of todo) {
  console.log(`\n${app}`);
  try {
    const g = await generate(app, { llm, search: pickSearch(llm) }, (e) => { if (e.t === "step" && e.state !== "run") console.log(`  ${e.state === "ok" ? "✓" : "!"} ${e.label}${e.note ? ` (${e.note})` : ""}`); });
    writeFileSync(`data/drafts/${slugify(app)}.json`, JSON.stringify({ ...g, origin: "batch" }, null, 1) + "\n");
    console.log("  saved", tally(g));
  } catch (e) { console.log("  failed:", e instanceof Error ? e.message : e); }
}
