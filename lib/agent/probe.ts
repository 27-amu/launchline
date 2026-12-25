import type { Probe } from "../schema";
import { safeGet } from "./fetchPage";

type Get = (url: string) => Promise<{ ok: boolean; text: string }>;
const get: Get = async (url) => {
  const { res } = await safeGet(url, "application/json,text/plain", 7000);
  return { ok: res.ok, text: (await res.text()).slice(0, 200_000) };
};

export function baseDomain(input: string): string {
  const h = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : "";
}

/** Read a provider's public sign-in metadata. Nothing is registered and no credential is sent. */
export async function probeOAuth(domain: string, fetcher: Get = get): Promise<{ probes: Probe[]; docs: string[] }> {
  const d = baseDomain(domain);
  if (!d) return { probes: [], docs: [] };
  const parts = d.split(".");
  const keep = /^(co|com|org|net|gov|ac)$/.test(parts.at(-2) ?? "") && (parts.at(-1) ?? "").length === 2 ? 3 : 2;
  const root = parts.slice(-keep).join(".");
  const hosts = [...new Set([d, `mcp.${root}`, `api.${root}`, `auth.${root}`, `login.${root}`, `accounts.${root}`, `identity.${root}`, `app.${root}`])];
  const at = new Date().toISOString();

  const found = await Promise.all(hosts.flatMap((h) => ["oauth-authorization-server", "openid-configuration"].map(async (w): Promise<Probe | null> => {
    const url = `https://${h}/.well-known/${w}`;
    try {
      const r = await fetcher(url);
      const j = r.ok ? JSON.parse(r.text) : null;
      if (!j || typeof j !== "object" || !(j.authorization_endpoint || j.token_endpoint)) return null;
      const reg = typeof j.registration_endpoint === "string";
      const open = Array.isArray(j.token_endpoint_auth_methods_supported) && j.token_endpoint_auth_methods_supported.includes("none");
      return { name: h.startsWith("mcp.") ? "MCP sign-in server" : "Sign-in discovery", url, at,
        result: reg ? (open ? "yes" : "info") : "no",
        finding: reg
          ? `Live. Advertises a registration endpoint${open ? ", and clients without a secret are allowed" : ", but it may not be open to outsiders"}. We read the page and did not register a client.`
          : "Live. No registration endpoint, so an agent cannot create the app by itself here." };
    } catch { return null; }
  })));
  const probes = found.filter((p): p is Probe => !!p)
    .filter((p, i, a) => a.findIndex((q) => new URL(q.url).host === new URL(p.url).host) === i);

  const docHosts = [`docs.${root}`, `developers.${root}`, `developer.${root}`, d];
  const docs = (await Promise.all(docHosts.map(async (h) => {
    try {
      const r = await fetcher(`https://${h}/llms.txt`);
      if (!r.ok || /<html/i.test(r.text.slice(0, 300))) return [];
      return r.text.split("\n").filter((l) => /oauth|auth|review|publish|distribut|marketplace|verif|app.?store|scope|rate.?limit/i.test(l) && /https?:\/\//.test(l)).slice(0, 25).map((l) => l.trim().slice(0, 220));
    } catch { return []; }
  }))).flat().slice(0, 40);

  if (!probes.length) probes.push({ name: "Sign-in discovery", url: `https://${d}/.well-known/oauth-authorization-server`, at, result: "info",
    finding: `No public sign-in metadata at the ${hosts.length} usual addresses. Many providers do not publish it, so this says nothing about OAuth support.` });
  return { probes, docs };
}
