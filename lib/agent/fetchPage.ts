import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parse } from "node-html-parser";

export type Fetched = { ok: true; url: string; text: string; title: string; via: "direct" | "reader" } | { ok: false; url: string; error: string };

const MAX_BYTES = 3_000_000;
const UA = "Mozilla/5.0 (compatible; LaunchlineBot/1.0; reads public developer docs)";

/** Addresses on private, loopback, link-local or otherwise internal networks. */
export function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19));
  }
  return v === "::" || v === "::1" || /^(fc|fd|fe[89ab]|ff)/.test(v);
}

/** The URL comes from a model or a stranger, so only public https hosts are allowed. */
export async function assertPublic(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("not a valid address"); }
  if (u.protocol !== "https:") throw new Error("only https addresses are opened");
  if (u.username || u.password) throw new Error("addresses with a login in them are not opened");
  if (u.port && u.port !== "443") throw new Error("only the standard port is opened");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /\.(local|internal|localhost|test|arpa)$/i.test(host)) throw new Error("not a public website");
  const found = await lookup(host, { all: true }).catch(() => []);
  if (!found.length) throw new Error("could not find that site");
  if (found.some((a) => isPrivateAddress(a.address))) throw new Error("not a public website");
  return u;
}

async function readCapped(r: Response): Promise<string> {
  const reader = r.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.byteLength;
    if (n > MAX_BYTES) { await reader.cancel(); break; }
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** Follow redirects by hand so that every hop is checked. */
export async function safeGet(raw: string, accept: string, ms = 12_000): Promise<{ res: Response; url: string }> {
  let next = raw;
  const signal = AbortSignal.timeout(ms);
  for (let i = 0; i < 6; i++) {
    const u = await assertPublic(next);
    const res = await fetch(u, { redirect: "manual", signal, headers: { "user-agent": UA, accept, "accept-language": "en" } });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) { next = new URL(loc, u).toString(); continue; }
    return { res, url: u.toString() };
  }
  throw new Error("too many redirects");
}

const BLOCK = /^(p|div|section|article|li|ul|ol|table|tr|h[1-6]|pre|br|dt|dd|summary|details|blockquote|main|header|footer)$/i;

export function htmlToText(html: string): { title: string; text: string } {
  const root = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false, pre: true } });
  const title = root.querySelector("title")?.text.trim() ?? "";
  root.querySelectorAll("script,style,noscript,svg,nav,iframe,template").forEach((n) => n.remove());
  // Longest of the likely containers: some docs sites also use <article> for small teaser cards.
  const pick = [...root.querySelectorAll("article"), ...root.querySelectorAll("main"), ...root.querySelectorAll("[role=main]")]
    .sort((a, b) => b.text.length - a.text.length)[0];
  const body = pick && pick.text.trim().length > 600 ? pick : root.querySelector("body") ?? root;
  const out: string[] = [];
  const walk = (n: any) => {
    if (n.nodeType === 3) { out.push(n.text); return; }
    const tag = n.rawTagName ?? "";
    const block = BLOCK.test(tag);
    if (block) out.push("\n");
    if (/^(td|th)$/i.test(tag)) out.push(" ");
    for (const c of n.childNodes ?? []) walk(c);
    if (block) out.push("\n");
  };
  walk(body);
  const text = out.join("").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { title, text };
}

const cleanMarkdown = (s: string) =>
  s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]{1,3}/g, (m) => (m === "_" ? "_" : ""));

/** Open a page as plain text. Falls back to a public reader for pages that need JavaScript. */
export async function fetchPage(raw: string): Promise<Fetched> {
  let direct = "";
  let title = "";
  let finalUrl = raw;
  let error = "";
  try {
    const { res, url } = await safeGet(raw, "text/html,text/markdown;q=0.9,application/json;q=0.8,text/plain;q=0.7");
    finalUrl = url;
    if (!res.ok) error = `the site answered ${res.status}`;
    else {
      const type = res.headers.get("content-type") ?? "";
      const body = await readCapped(res);
      if (/html/.test(type)) ({ title, text: direct } = htmlToText(body));
      else if (/markdown|text\/plain/.test(type)) direct = cleanMarkdown(body);
      else if (/json/.test(type)) direct = body;
      else error = `not a readable page (${type || "unknown type"})`;
    }
  } catch (e) { error = e instanceof Error ? e.message : "could not open the page"; }

  if (direct.length > 700) return { ok: true, url: finalUrl, text: direct, title, via: "direct" };

  // A nearly empty page usually means it is drawn by JavaScript. The reader renders it for us.
  if (process.env.READER_FALLBACK !== "off" && !/not a public|not a valid|only https|could not find that site|login in them|standard port/.test(error)) {
    try {
      const r = await fetch(`https://r.jina.ai/${finalUrl}`, { signal: AbortSignal.timeout(20_000), headers: { accept: "text/plain" } });
      const t = r.ok ? cleanMarkdown(await readCapped(r)) : "";
      if (t.length > Math.max(400, direct.length)) return { ok: true, url: finalUrl, text: t, title: title || (t.match(/^Title: (.*)$/m)?.[1] ?? ""), via: "reader" };
    } catch { /* keep the direct result or the first error */ }
  }
  if (direct.length > 80) return { ok: true, url: finalUrl, text: direct, title, via: "direct" };
  return { ok: false, url: raw, error: error || "the page was empty" };
}
