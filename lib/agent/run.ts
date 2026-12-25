import { GuideDraft, slugify, type CheckedClaim, type Claim, type Guide, type Probe } from "../schema";
import { checkAll, normalise, pageKey, type Page } from "../verify";
import { isManaged } from "../managed";
import { fetchPage, type Fetched } from "./fetchPage";
import { probeOAuth } from "./probe";
import { CONTEXT_CHECK, SYSTEM, task } from "./prompt";
import type { Llm, Msg, Tool } from "./llm";
import type { Search } from "./search";
import { z } from "zod";

export type Event =
  | { t: "step"; id: string; kind: "plan" | "search" | "read" | "test" | "write" | "check" | "fix"; label: string; state: "run" | "ok" | "warn"; note?: string }
  | { t: "guide"; guide: Guide; saved: boolean }
  | { t: "error"; message: string };

export type Deps = {
  llm: Llm;
  search: Search | null;
  open?: (url: string) => Promise<Fetched>;
  probe?: typeof probeOAuth;
  now?: () => number;
  budgetMs?: number;
};

const LIMITS = { rounds: 16, searches: 6, pages: 16, pageChars: 9000 };

/** Keep only what every provider's tool format accepts. Real limits are checked afterwards with zod. */
export function toolSchema(node: any): any {
  if (node.anyOf) {
    const real = node.anyOf.find((x: any) => x.type !== "null");
    return toolSchema({ ...real, description: node.description });
  }
  const out: any = { type: node.type };
  if (node.description) out.description = node.description;
  if (node.enum) out.enum = node.enum;
  if (node.items) out.items = toolSchema(node.items);
  if (node.properties) {
    out.properties = Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, toolSchema(v)]));
    const nullable = Object.entries<any>(node.properties).filter(([, v]) => v.anyOf?.some((x: any) => x.type === "null") || "default" in v).map(([k]) => k);
    out.required = (node.required ?? []).filter((k: string) => !nullable.includes(k));
  }
  return out;
}

const TOOLS: Tool[] = [
  { name: "search_web", description: "Search the web for official developer docs. Returns titles and addresses only.", schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "open_page", description: "Open a public page and read it. Only pages opened here can be used as evidence.", schema: { type: "object", properties: { url: { type: "string" }, looking_for: { type: "string", description: "A few words on what you hope to find, so the most relevant parts are shown." } }, required: ["url"] } },
  { name: "test_sign_in", description: "Read the provider's public OAuth metadata and check if an agent could register itself. Sends no credentials.", schema: { type: "object", properties: { domain: { type: "string" } }, required: ["domain"] } },
  { name: "submit_guide", description: "Submit the finished guide. It is checked against the pages you opened.", schema: toolSchema(z.toJSONSchema(GuideDraft, { io: "input" })) },
];

const TERMS = /oauth|review|approv|verif|days|weeks|limit|maximum|test user|install|distribut|marketplace|publish|scope|permission|redirect|client secret|certif|partner|admin|expire|refresh|pricing|plan|sandbox|production|apply|request access/gi;

/** Long pages are cut to the most relevant parts for the model. The full text is kept for checking quotes. */
export function focus(text: string, hint = "", max = LIMITS.pageChars): string {
  if (text.length <= max) return text;
  const words = hint.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const parts: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if (cur.length + line.length > 700 && cur) { parts.push(cur); cur = ""; }
    cur += line.slice(0, 1500) + "\n";
  }
  if (cur) parts.push(cur);
  const score = (p: string, i: number) => new Set((p.match(TERMS) ?? []).map((x) => x.toLowerCase())).size + (/\d/.test(p) ? 1 : 0) + words.filter((w) => p.toLowerCase().includes(w)).length * 2 + (i === 0 ? 5 : 0);
  let used = 0;
  const keep = new Set<number>();
  for (const { i, p } of parts.map((p, i) => ({ i, p, s: score(p, i) })).sort((a, b) => b.s - a.s)) {
    if (used + p.length > max) continue;
    keep.add(i); used += p.length;
  }
  return parts.map((p, i) => (keep.has(i) ? p : keep.has(i - 1) ? "[part left out]\n" : "")).join("");
}

/** Shorten over-long strings and lists in place instead of making the model write everything again. */
function parseDraft(input: any): { ok: true; draft: GuideDraft } | { ok: false; errors: string } {
  const data = structuredClone(input);
  for (let i = 0; i < 4; i++) {
    const r = GuideDraft.safeParse(data);
    if (r.success) return { ok: true, draft: r.data };
    let fixed = false;
    for (const issue of r.error.issues) {
      const path = [...issue.path] as (string | number)[];
      const last = path.pop();
      const parent = path.reduce<any>((o, k) => o?.[k], data);
      if (last === undefined || parent == null) continue;
      const v = parent[last];
      if (issue.code === "too_big" && typeof v === "string") { parent[last] = v.slice(0, Number((issue as any).maximum) - 1).replace(/\s+\S*$/, "") + "…"; fixed = true; }
      else if (issue.code === "too_big" && Array.isArray(v)) { parent[last] = v.slice(0, Number((issue as any).maximum)); fixed = true; }
      else if (last === "days" && v === undefined) { parent[last] = null; fixed = true; }
      else if (last === "id" && typeof v === "string") {
        // Keep references in step with a cleaned-up id.
        const id = slugify(v).slice(0, 24);
        const swap = (o: any): any => { if (Array.isArray(o)) o.forEach((x, n) => (x === v ? (o[n] = id) : swap(x))); else if (o && typeof o === "object") Object.values(o).forEach(swap); };
        swap(data); parent[last] = id; fixed = true;
      }
    }
    if (!fixed) return { ok: false, errors: r.error.issues.slice(0, 12).map((x) => `${x.path.join(".")}: ${x.message}`).join("\n") };
  }
  return { ok: false, errors: "The guide does not fit the format." };
}

function passage(c: Claim, pages: Page[]): string | null {
  const p = pages.find((x) => pageKey(x.url) === pageKey(c.evidence?.url ?? ""));
  if (!p || !c.evidence) return null;
  const t = normalise(p.text);
  const i = t.indexOf(normalise(c.evidence.quote));
  return i < 0 ? null : t.slice(Math.max(0, i - 900), i + 700);
}

/**
 * Second opinion on meaning. Quote matching proves that the words exist, not that they are about this claim.
 * Added after our own LinkedIn draft used a wait time that belonged to a different LinkedIn API.
 */
export async function contextCheck(llm: Llm, app: string, claims: CheckedClaim[], pages: Page[], signal?: AbortSignal): Promise<CheckedClaim[]> {
  const items = claims.filter((c) => c.status === "matched" || c.status === "secondhand").map((c) => ({ id: c.id, claim: c.text, passage: passage(c, pages) })).filter((x) => x.passage);
  if (!items.length) return claims;
  const tool: Tool = { name: "verdicts", description: "One verdict for each claim.", schema: { type: "object", required: ["verdicts"], properties: { verdicts: { type: "array", items: { type: "object", required: ["id", "verdict"], properties: { id: { type: "string" }, verdict: { type: "string", enum: ["ok", "wrong", "unclear"] }, reason: { type: "string" } } } } } } };
  const r = await llm.chat({ system: CONTEXT_CHECK, tools: [tool], force: "verdicts", maxTokens: 4000, signal, messages: [{ role: "user", text: `App: ${JSON.stringify(app)}\n\n${items.map((x) => `### ${x.id}\nClaim: ${x.claim}\nPassage: ${x.passage}`).join("\n\n")}` }] });
  const list: any[] = r.calls.find((c) => c.name === "verdicts")?.args?.verdicts ?? [];
  const by = new Map(list.map((v) => [v.id, v]));
  return claims.map((c) => {
    const v = by.get(c.id);
    if (!v || v.verdict === "ok") return c;
    return { ...c, status: "unmatched" as const, why: `The words are on the page, but ${v.verdict === "wrong" ? "they are about something else" : "the passage does not clearly support this"}. ${String(v.reason ?? "").slice(0, 200)}`.trim() };
  });
}

/** A wait may only be called "stated" if a confirmed claim on that stage carries the same number. */
export function settleTimes(g: GuideDraft, claims: CheckedClaim[]): GuideDraft {
  const good = new Map(claims.filter((c) => c.status === "matched").map((c) => [c.id, c.text]));
  const paths = g.paths.map((p) => ({ ...p, stages: p.stages.map((s) => {
    if (s.gate.wait.basis !== "stated") return s;
    const nums = s.gate.wait.text.match(/\d+/g) ?? [];
    const backed = s.claims.some((id) => { const t = good.get(id); return t && nums.every((n) => t.includes(n)); });
    return backed ? s : { ...s, gate: { ...s.gate, wait: { ...s.gate.wait, basis: "estimate" as const } } };
  }) }));
  return { ...g, paths };
}

export async function generate(app: string, deps: Deps, emit: (e: Event) => void): Promise<Guide> {
  const { llm, search } = deps;
  const open = deps.open ?? fetchPage;
  const probe = deps.probe ?? probeOAuth;
  const now = deps.now ?? Date.now;
  const deadline = now() + (deps.budgetMs ?? 230_000);
  const signal = AbortSignal.timeout((deps.budgetMs ?? 230_000) + 45_000);

  const pages: Page[] = [];
  const probes: Probe[] = [];
  let n = 0;
  const step = (kind: Extract<Event, { t: "step" }>["kind"], label: string) => {
    const id = `s${++n}`;
    emit({ t: "step", id, kind, label, state: "run" });
    return (state: "ok" | "warn", note?: string) => emit({ t: "step", id, kind, label, state, note });
  };

  const runProbe = async (domain: string) => {
    const done = step("test", `Testing sign-in addresses at ${domain}`);
    const r = await probe(domain);
    for (const p of r.probes) if (!probes.some((q) => q.url === p.url)) probes.push(p);
    const hit = r.probes.find((p) => p.result !== "info") ?? r.probes[0];
    done(r.probes.some((p) => p.result === "yes") ? "ok" : "warn", hit?.finding);
    return r;
  };

  let firstProbe = "", docs = "";
  if (/\.[a-z]{2,}(\/|$)/i.test(app)) {
    const r = await runProbe(app);
    firstProbe = r.probes.map((p) => `${p.url}: ${p.finding}`).join("\n");
    docs = r.docs.join("\n");
  }

  const messages: Msg[] = [{ role: "user", text: task(app, firstProbe, docs) }];
  const tools = search ? TOOLS : TOOLS.filter((t) => t.name !== "search_web");
  let draft: GuideDraft | null = null;
  let claims: CheckedClaim[] = [];
  let searches = 0, reads = 0, badDrafts = 0, repaired = false;

  for (let round = 0; round < LIMITS.rounds + 4; round++) {
    const late = now() > deadline || round >= LIMITS.rounds;
    const thinking = step("plan", late ? "Writing with what it has" : round === 0 ? `Working out what ${app} is` : pages.length < 3 ? "Deciding what to read next" : "Reading and comparing");
    const r = await llm.chat({ system: SYSTEM, messages, tools, force: late ? "submit_guide" : undefined, signal });
    thinking("ok", r.text.trim().slice(0, 180) || undefined);
    messages.push({ role: "assistant", raw: r.raw, calls: r.calls });
    if (!r.calls.length) {
      messages.push({ role: "user", text: "Continue with a tool call. When you have enough, call submit_guide." });
      continue;
    }

    let finished = false;
    const results = await Promise.all(r.calls.map(async (c) => {
      const reply = (content: string) => ({ id: c.id, name: c.name, content });
      try {
        if (c.name === "search_web") {
          const q = String(c.args.query ?? "").slice(0, 160);
          if (!search || ++searches > LIMITS.searches) return reply("No searches left. Open likely docs pages directly, or submit.");
          const done = step("search", `Searching: ${q}`);
          const hits = await search.run(q).catch((e) => { done("warn", e.message); return null; });
          if (!hits) return reply("Search failed. Open likely docs addresses directly.");
          done(hits.length ? "ok" : "warn", `${hits.length} results`);
          return reply(hits.map((h) => `${h.title}\n${h.url}\n${h.snippet}`).join("\n\n") || "No results.");
        }
        if (c.name === "open_page") {
          const url = String(c.args.url ?? "");
          if (++reads > LIMITS.pages) return reply("No page reads left. Submit the guide now.");
          const done = step("read", url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 110));
          const p = await open(url);
          if (!p.ok) { done("warn", `Could not open it: ${p.error}`); return reply(`Could not open: ${p.error}`); }
          if (!pages.some((x) => pageKey(x.url) === pageKey(p.url))) pages.push({ url: p.url, text: p.text });
          if (pageKey(url) !== pageKey(p.url)) pages.push({ url, text: p.text });
          done("ok", `${Math.max(1, Math.round(p.text.length / 1000))}k characters${p.via === "reader" ? ", opened with a page reader" : ""}`);
          return reply(`Address: ${p.url}\nTitle: ${p.title}\n<page>\n${focus(p.text, String(c.args.looking_for ?? ""))}\n</page>`);
        }
        if (c.name === "test_sign_in") {
          const x = await runProbe(String(c.args.domain ?? ""));
          return reply(x.probes.map((p) => `${p.url}: ${p.finding}`).join("\n") + (x.docs.length ? `\nPages from the provider's index:\n${x.docs.join("\n")}` : ""));
        }
        if (c.name === "submit_guide") {
          const w = step("write", repaired ? "Submitting the corrected guide" : "Submitting the guide for checking");
          const parsed = parseDraft(c.args);
          if (!parsed.ok) {
            w("warn", "The format was not right. Asking for a fix.");
            if (++badDrafts > 2) throw new Error("The model could not produce a valid guide.");
            return reply(`Not accepted. Fix these and submit again:\n${parsed.errors}`);
          }
          w("ok", `${parsed.draft.claims.length} claims`);

          const done = step("check", "Checking every quote and number against the pages");
          let checked = checkAll(parsed.draft.claims, pages, parsed.draft.officialDomains, probes);
          const lost = checked.filter((x) => x.status === "unmatched").length;
          done(lost ? "warn" : "ok", lost ? `${lost} of ${checked.length} failed` : "All found");

          const ctx = step("check", "Checking that each passage is about the right thing");
          const before = checked.filter((x) => x.status === "unmatched").length;
          try {
            checked = await contextCheck(llm, app, checked, pages, signal);
            const more = checked.filter((x) => x.status === "unmatched").length - before;
            ctx(more ? "warn" : "ok", more ? `${more} quoted correctly but about something else` : "No mix-ups found");
          } catch { ctx("warn", "This check did not finish, so it was skipped"); }

          draft = parsed.draft; claims = checked;
          const failed = checked.filter((x) => x.status === "unmatched");
          if (failed.length && !repaired && !late) {
            repaired = true;
            step("fix", `Sending ${failed.length} back to be proved or removed`)("ok");
            return reply(`These claims failed the check:\n${failed.map((x) => `- ${x.id}: ${x.why}`).join("\n")}\n\nFor each one, open the right page and give an exact quote, or remove the claim and add an entry in unknowns. Also correct any step, stage, summary or blocker that relied on it. Then call submit_guide with the whole guide.`);
          }
          finished = true;
          return reply("Accepted.");
        }
        return reply("There is no such tool.");
      } catch (e) {
        if (c.name === "submit_guide") throw e;
        return reply(`That failed: ${e instanceof Error ? e.message : "unknown error"}`);
      }
    }));
    messages.push({ role: "tools", results });
    if (finished && draft) break;
  }
  if (!draft) throw new Error("The agent ran out of time before it could write a guide. Try again, or give the website instead of the name.");

  const d: GuideDraft = settleTimes(draft, claims);
  const managed = isManaged(d.name) || isManaged(app);
  return {
    ...d, claims, probes, slug: slugify(d.name), origin: "live", checkedAt: new Date(now()).toISOString().slice(0, 10),
    ownApp: { managed: managed ? "yes" : "no", text: d.ownApp.managed === (managed ? "yes" : "no") ? d.ownApp.text
      : managed ? "Composio lists a managed app for this one, so you may be able to launch without your own. Register your own when you want your name on the consent screen, other scopes or your own rate limit."
      : "We did not find this app in Composio's list of managed OAuth apps, so plan to register your own." },
  };
}
