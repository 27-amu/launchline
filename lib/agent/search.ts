import type { Llm } from "./llm";

export type Hit = { title: string; url: string; snippet: string };
export type Search = { name: string; run(q: string): Promise<Hit[]> };

const json = async (url: string, init: RequestInit) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`search answered ${r.status}`);
  return r.json();
};

/** Gemini returns redirect links. Read where they go so the source is the real page. */
async function unwrap(u: string): Promise<string> {
  if (!u.includes("grounding-api-redirect")) return u;
  try {
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(6000) });
    return r.headers.get("location") ?? u;
  } catch { return u; }
}

/** A search key is optional. Without one we use the web search built into the model provider. */
export function pickSearch(llm: Llm, env: Record<string, string | undefined> = process.env): Search | null {
  if (env.TAVILY_API_KEY) return { name: "Tavily", async run(q) {
    const r = await json("https://api.tavily.com/search", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${env.TAVILY_API_KEY}` }, body: JSON.stringify({ query: q, max_results: 7 }) });
    return (r.results ?? []).map((x: any) => ({ title: x.title, url: x.url, snippet: String(x.content ?? "").slice(0, 280) }));
  } };
  if (llm.provider === "anthropic") return { name: "Claude web search", async run(q) {
    const r = await json("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: llm.name, max_tokens: 1024, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }],
        messages: [{ role: "user", content: `Search the web once for: ${q}\nThen reply with only "done".` }] }) });
    return (r.content ?? []).filter((b: any) => b.type === "web_search_tool_result" && Array.isArray(b.content))
      .flatMap((b: any) => b.content).filter((x: any) => x.url).slice(0, 8).map((x: any) => ({ title: x.title ?? "", url: x.url, snippet: x.page_age ?? "" }));
  } };
  if (llm.provider === "gemini") return { name: "Google Search", async run(q) {
    const r = await json(`https://generativelanguage.googleapis.com/v1beta/models/${llm.name}:generateContent`, { method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: `Search the web for: ${q}. List the most useful official pages.` }] }], tools: [{ google_search: {} }] }) });
    const chunks = (r.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).filter((c: any) => c.web?.uri).slice(0, 8);
    return Promise.all(chunks.map(async (c: any) => ({ title: c.web.title ?? "", url: await unwrap(c.web.uri), snippet: "" })));
  } };
  return null;
}
