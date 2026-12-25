import { describe, expect, it } from "vitest";
import { generate, focus, settleTimes, toolSchema, type Event } from "../lib/agent/run";
import { assertPublic, htmlToText, isPrivateAddress } from "../lib/agent/fetchPage";
import { baseDomain, probeOAuth } from "../lib/agent/probe";
import type { ChatArgs, Llm, Reply } from "../lib/agent/llm";
import { GuideDraft } from "../lib/schema";
import { z } from "zod";

const T = (text: string, days: number | null, basis: string) => ({ text, days, basis });
const docs = "https://developers.fable.app/oauth";
const page = `OAuth apps\nCreate an app in the portal.\nUnreviewed apps can be installed by up to 20 accounts.\n${"Filler text about nothing. ".repeat(60)}\nAds API upgrades\nThe review process can take up to 30 business days.\n`;

const guide = (claims: any[], wait: any = T("Up to 30 business days", 42, "stated")) => ({
  name: "Fable", domain: "fable.app", officialDomains: ["fable.app"], summary: "Works for 20 customers, then a review.",
  ownApp: { managed: "yes", text: "The model guessed that this is managed." },
  nextAction: { label: "Open the portal", url: docs, why: "Start here." },
  paths: [{ id: "main", label: "Main", scopes: [], answer: "20 customers now.", stages: [
    { name: "You", reach: "self", limit: "One account", gate: { kind: "none", text: "Create it.", handsOn: T("10 minutes", 0, "estimate"), wait: T("None", 0, "estimate") }, claims: [] },
    { name: "First customers", reach: "some", limit: "20 accounts", gate: { kind: "switch", text: "Share the link.", handsOn: T("5 minutes", 0, "estimate"), wait: T("None", 0, "estimate") }, claims: ["cap"] },
    { name: "Everyone", reach: "all", limit: "No limit", gate: { kind: "review", text: "Review.", handsOn: T("1 day", 0, "estimate"), wait }, claims: ["time"] }] }],
  steps: [{ title: "Create it", owner: "you", detail: "Use the portal.", claims: [] }, { title: "Submit", owner: "provider", detail: "Wait.", claims: ["time"] }],
  blockers: [], claims, unknowns: [],
});
const cap = { id: "cap", kind: "sourced", text: "Unreviewed apps stop at 20 accounts.", evidence: { url: docs, quote: "installed by up to 20 accounts" } };
const time = { id: "time", kind: "sourced", text: "App review takes up to 30 business days.", evidence: { url: docs, quote: "can take up to 30 business days" } };
const lie = { id: "lie", kind: "sourced", text: "Review costs 500 dollars.", evidence: { url: docs, quote: "a fee of 500 dollars" } };

/** A scripted model. It reads one page, submits a guide with one lie and one mix-up, then corrects itself. */
function scripted(seen: ChatArgs[]): Llm {
  let turn = 0;
  const call = (name: string, args: any): Reply => ({ text: "", raw: [], calls: [{ id: `c${turn}`, name, args }] });
  return { name: "scripted", provider: "openai", async chat(a) {
    seen.push(structuredClone({ ...a, signal: undefined }));
    if (a.force === "verdicts") {
      const text = (a.messages[0] as any).text as string;
      const ids = [...text.matchAll(/^### (\S+)/gm)].map((m) => m[1]);
      return call("verdicts", { verdicts: ids.map((id) => (id === "time" ? { id, verdict: "wrong", reason: "This wait is for the Ads API." } : { id, verdict: "ok" })) });
    }
    turn++;
    if (turn === 1) return call("open_page", { url: docs });
    if (turn === 2) return call("submit_guide", guide([cap, time, lie]));
    return call("submit_guide", { ...guide([cap], T("Not published", null, "unknown")), unknowns: [{ question: "How long is review?", how: "Ask support." }] });
  } };
}
const deps = (llm: Llm) => ({ llm, search: null, open: async (url: string) => ({ ok: true as const, url, text: page, title: "OAuth", via: "direct" as const }), probe: async () => ({ probes: [], docs: [] }) });

describe("the agent", () => {
  it("catches a made-up quote and a real quote about the wrong thing, then makes the model fix both", async () => {
    const seen: ChatArgs[] = []; const events: Event[] = [];
    const g = await generate("Fable", deps(scripted(seen)), (e) => events.push(e));
    const sentBack = JSON.stringify(seen.at(-2)!.messages) + JSON.stringify(seen.at(-1)!.messages);
    expect(sentBack).toContain("lie: The quoted words are not on the cited page");
    expect(sentBack).toContain("This wait is for the Ads API");
    expect(g.claims.map((c) => [c.id, c.status])).toEqual([["cap", "matched"]]);
    expect(g.unknowns).toHaveLength(1);
    expect(g.paths[0].stages[2].gate.wait.basis).toBe("unknown");
    expect(events.some((e) => e.t === "step" && e.kind === "fix")).toBe(true);
  });
  it("looks up the managed app itself instead of trusting the model", async () => {
    const g = await generate("Fable", deps(scripted([])), () => {});
    expect(g.ownApp.managed).toBe("no");
  });
  it("keeps a failed claim visible as unconfirmed if the model will not fix it", async () => {
    const stubborn: Llm = { name: "s", provider: "openai", async chat(a) {
      if (a.force === "verdicts") return { text: "", raw: [], calls: [] };
      const first = a.messages.length === 1;
      return { text: "", raw: [], calls: [{ id: "x", name: first ? "open_page" : "submit_guide", args: first ? { url: docs } : guide([cap, lie, time]) }] };
    } };
    const g = await generate("Fable", deps(stubborn), () => {});
    expect(g.claims.find((c) => c.id === "lie")!.status).toBe("unmatched");
  });
  it("takes back 'stated' from a wait that has no confirmed claim behind it", () => {
    const d = GuideDraft.parse(guide([cap, time]));
    expect(settleTimes(d, [{ ...time, kind: "sourced", status: "unmatched", why: "" } as any]).paths[0].stages[2].gate.wait.basis).toBe("estimate");
    expect(settleTimes(d, [{ ...time, kind: "sourced", status: "matched", why: "" } as any]).paths[0].stages[2].gate.wait.basis).toBe("stated");
  });
  it("trims over-long text instead of failing", async () => {
    const long: Llm = { name: "s", provider: "openai", async chat(a) {
      if (a.force === "verdicts") return { text: "", raw: [], calls: [] };
      const first = a.messages.length === 1;
      return { text: "", raw: [], calls: [{ id: "x", name: first ? "open_page" : "submit_guide", args: first ? { url: docs } : { ...guide([cap]), summary: "word ".repeat(300) } }] };
    } };
    expect((await generate("Fable", deps(long), () => {})).summary.length).toBeLessThanOrEqual(420);
  });
  it("keeps the useful part of a very long page", () => {
    const t = `${"Nothing here. ".repeat(3000)}\nReview takes 10 days after you apply for marketplace approval.\n${"More nothing. ".repeat(3000)}`;
    const f = focus(t, "review time");
    expect(f).toContain("Review takes 10 days");
    expect(f.length).toBeLessThan(10_000);
  });
  it("sends a plain tool format that every provider accepts", () => {
    const s = JSON.stringify(toolSchema(z.toJSONSchema(GuideDraft, { io: "input" })));
    expect(s).not.toMatch(/anyOf|\$schema|additionalProperties|"pattern"|"null"/);
  });
});

describe("opening pages safely", () => {
  it("refuses private and odd addresses", async () => {
    for (const u of ["http://example.com", "https://localhost/x", "https://127.0.0.1/", "https://[::1]/", "https://169.254.169.254/latest", "https://a.internal/", "https://user:pw@example.com/", "https://example.com:8443/", "file:///etc/passwd"])
      await expect(assertPublic(u), u).rejects.toThrow();
    for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.1.1", "100.64.0.1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "0.0.0.0"]) expect(isPrivateAddress(ip), ip).toBe(true);
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
  });
  it("reads collapsed sections and skips teaser cards", () => {
    const { text } = htmlToText(`<html><head><title>T</title></head><body><nav>Menu</nav><article>Teaser card</article><main><h1>Help</h1><details><summary>How long?</summary><p>Six&nbsp;weeks</p></details>${"<p>Body text goes here.</p>".repeat(40)}</main><script>bad()</script></body></html>`);
    expect(text).toContain("Six weeks");
    expect(text).not.toMatch(/bad\(\)|Menu|Teaser/);
  });
});

describe("testing sign-in addresses", () => {
  const meta = (o: object) => ({ ok: true, text: JSON.stringify({ issuer: "x", authorization_endpoint: "a", token_endpoint: "t", ...o }) });
  it("tells open self-registration from none", async () => {
    const r = await probeOAuth("fable.app", async (u) =>
      u.startsWith("https://mcp.fable.app/.well-known/oauth") ? meta({ registration_endpoint: "r", token_endpoint_auth_methods_supported: ["none"] })
      : u.startsWith("https://fable.app/.well-known/openid") ? meta({}) : { ok: false, text: "" });
    expect(r.probes.map((p) => [p.name, p.result])).toEqual([["Sign-in discovery", "no"], ["MCP sign-in server", "yes"]]);
  });
  it("does not read silence as 'no OAuth'", async () => {
    const r = await probeOAuth("fable.app", async () => { throw new Error("down"); });
    expect(r.probes[0].result).toBe("info");
    expect(r.probes[0].finding).toContain("says nothing about OAuth support");
  });
  it("cleans up what people type", () => {
    expect(baseDomain("https://www.Cal.com/pricing?x=1")).toBe("cal.com");
    expect(baseDomain("not a site")).toBe("");
  });
});

describe("a visitor's own key", () => {
  it("picks the provider from the key, and never falls back to the server's key", async () => {
    const { pickLlm } = await import("../lib/agent/llm");
    expect(pickLlm({ ANTHROPIC_API_KEY: "sk-ant-x" })?.provider).toBe("anthropic");
    expect(pickLlm({ GEMINI_API_KEY: "x" })?.provider).toBe("gemini");
    expect(pickLlm({})).toBeNull();
  });
});
