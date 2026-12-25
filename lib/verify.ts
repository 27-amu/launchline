import type { CheckedClaim, Claim, Probe } from "./schema";

export type Page = { url: string; text: string };

const WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  ten: "10", eleven: "11", twelve: "12", twenty: "20", thirty: "30", ninety: "90",
};

/** Lower-case, straighten quotes and dashes, collapse whitespace, so only wording has to match. */
export function normalise(s: string): string {
  return s.normalize("NFKC").toLowerCase()
    .replace(/[\u2018\u2019\u201b\u2032]/g, "'").replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-").replace(/[\u200b\u00ad]/g, "")
    .replace(/\s+/g, " ").trim();
}

function numbersIn(s: string): string[] {
  const t = normalise(s).replace(/(\d),(\d{3})\b/g, "$1$2");
  const out = new Set<string>(t.match(/\d+(?:\.\d+)?/g) ?? []);
  for (const [w, n] of Object.entries(WORDS)) if (new RegExp(`\\b${w}\\b`).test(t)) out.add(n);
  return [...out];
}

/** Digits a claim relies on. "OAuth 2.0", years and small words like "one app" are not measurements. */
function measurements(s: string): string[] {
  const t = normalise(s).replace(/oauth 2\.[01]/g, "").replace(/\b(19|20)\d\d\b/g, "")
    .replace(/(\d),(\d{3})\b/g, "$1$2");
  return [...new Set(t.match(/\d+(?:\.\d+)?/g) ?? [])];
}

function hostOf(u: string): string {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
}
/** Forums on a provider's own domain are still written by users. */
const FORUM = /(^|\.)(community|forum|forums|discuss|answers)\.|\/(community|forum|forums|trailblazer-community)\//i;

export function isOfficial(url: string, officialDomains: string[]): boolean {
  const h = hostOf(url);
  if (FORUM.test(h + new URL(url).pathname)) return false;
  return officialDomains.some((d) => {
    const x = d.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    return h === x || h.endsWith("." + x);
  });
}

export function pageKey(u: string): string {
  try {
    const x = new URL(u);
    return x.hostname.replace(/^www\./, "") + x.pathname.replace(/\.md$/, "").replace(/\/+$/, "");
  } catch { return u; }
}

const WINDOW = 1100;

/**
 * Decide what a claim is worth. Three checks, all in code:
 *  1. the cited page is one we actually opened,
 *  2. the quoted words are on it,
 *  3. every number in the claim appears near those words.
 */
export function checkClaim(claim: Claim, pages: Page[], officialDomains: string[], probes: Probe[]): CheckedClaim {
  if (claim.kind === "estimate") {
    return { ...claim, status: "estimate", why: "Our estimate. No provider publishes this." };
  }
  if (claim.kind === "tested") {
    const url = claim.evidence?.url;
    const hit = url && probes.find((p) => pageKey(p.url) === pageKey(url));
    return hit
      ? { ...claim, status: "tested", why: `We called ${hit.url} on ${hit.at.slice(0, 10)}.` }
      : { ...claim, status: "unmatched", why: "Marked as tested, but there is no matching test on record." };
  }
  if (!claim.evidence) return { ...claim, status: "unmatched", why: "No source was given." };

  const { url, quote } = claim.evidence;
  const page = pages.find((p) => pageKey(p.url) === pageKey(url));
  if (!page) return { ...claim, status: "unmatched", why: "The cited page was never opened, so this could not be checked." };

  const hay = normalise(page.text);
  const needle = normalise(quote);
  const at = hay.indexOf(needle);
  if (at < 0) return { ...claim, status: "unmatched", why: "The quoted words are not on the cited page." };

  let near = false;
  let missing: string[] = [];
  for (let i = at; i >= 0; i = hay.indexOf(needle, i + 1)) {
    const windowText = hay.slice(Math.max(0, i - WINDOW), i + needle.length + WINDOW);
    const have = numbersIn(windowText);
    const lost = measurements(claim.text).filter((n) => !have.includes(n));
    if (lost.length === 0) { near = true; break; }
    missing = lost;
  }
  if (!near) {
    return { ...claim, status: "unmatched", why: `The page has the quote, but not the number ${missing.join(", ")} near it.` };
  }
  return isOfficial(url, officialDomains)
    ? { ...claim, status: "matched", why: "The quoted words and numbers are on the provider's own page." }
    : { ...claim, status: "secondhand", why: `Found on ${hostOf(url)}, but the provider did not write it.` };
}

export function checkAll(claims: Claim[], pages: Page[], officialDomains: string[], probes: Probe[]): CheckedClaim[] {
  return claims.map((c) => checkClaim(c, pages, officialDomains, probes));
}

/** Opens the source at the exact sentence in browsers that support text fragments. */
export function deepLink(e: { url: string; quote: string }): string {
  if (!e.quote || e.url.includes("#")) return e.url;
  return `${e.url}#:~:text=${encodeURIComponent(e.quote).replace(/-/g, "%2D")}`;
}
