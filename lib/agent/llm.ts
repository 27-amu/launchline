/** Two small adapters behind one interface: Anthropic, and anything that speaks the OpenAI chat format. */
export type Tool = { name: string; description: string; schema: Record<string, unknown> };
export type Call = { id: string; name: string; args: any };
export type Msg =
  | { role: "user"; text: string }
  | { role: "assistant"; raw: any; calls: Call[] }
  | { role: "tools"; results: { id: string; name: string; content: string }[] };
export type Reply = { text: string; calls: Call[]; raw: any };
export type ChatArgs = { system: string; messages: Msg[]; tools?: Tool[]; force?: string; maxTokens?: number; signal?: AbortSignal };
export type Llm = { name: string; provider: "anthropic" | "gemini" | "openai"; chat(a: ChatArgs): Promise<Reply> };

export class LlmError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal) {
  let last: LlmError | null = null;
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    const detail = (await r.text()).slice(0, 300);
    last = new LlmError(`The model provider answered ${r.status}. ${detail}`, r.status);
    if (r.status !== 429 && r.status < 500) break;
    const wait = Math.min(Number(r.headers.get("retry-after")) || 2 ** i * 2, 15);
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
  throw last!;
}

function anthropic(key: string, model: string): Llm {
  return {
    name: model, provider: "anthropic",
    async chat({ system, messages, tools, force, maxTokens = 12000, signal }) {
      const body: any = {
        model, max_tokens: maxTokens,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: messages.map((m) =>
          m.role === "user" ? { role: "user", content: m.text }
          : m.role === "assistant" ? { role: "assistant", content: m.raw }
          : { role: "user", content: m.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content })) }),
      };
      if (tools?.length) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
      if (force) body.tool_choice = { type: "tool", name: force };
      const h = { "x-api-key": key, "anthropic-version": "2023-06-01" };
      const send = () => post("https://api.anthropic.com/v1/messages", h, body, signal);
      const r = await send().catch((e) => {
        // Some models refuse a forced tool. Ask again without forcing.
        if (force && e instanceof LlmError && e.status === 400) { delete body.tool_choice; return send(); }
        throw e;
      });
      return {
        raw: r.content,
        text: r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join(""),
        calls: r.content.filter((b: any) => b.type === "tool_use").map((b: any) => ({ id: b.id, name: b.name, args: b.input })),
      };
    },
  };
}

function openaiStyle(key: string, model: string, base: string, provider: "gemini" | "openai"): Llm {
  return {
    name: model, provider,
    async chat({ system, messages, tools, force, maxTokens = 12000, signal }) {
      const body: any = {
        model, [provider === "openai" ? "max_completion_tokens" : "max_tokens"]: maxTokens,
        messages: [{ role: "system", content: system }, ...messages.flatMap((m): any[] =>
          m.role === "user" ? [{ role: "user", content: m.text }]
          // Sent back untouched: Gemini attaches thought signatures that must be returned.
          : m.role === "assistant" ? [m.raw]
          : m.results.map((r) => ({ role: "tool", tool_call_id: r.id, name: r.name, content: r.content })))],
      };
      if (tools?.length) body.tools = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }));
      if (force) body.tool_choice = { type: "function", function: { name: force } };
      const send = () => post(`${base.replace(/\/+$/, "")}/chat/completions`, { authorization: `Bearer ${key}` }, body, signal);
      const r = await send().catch((e) => {
        if (force && e instanceof LlmError && e.status === 400) { delete body.tool_choice; return send(); }
        throw e;
      });
      const m = r.choices?.[0]?.message ?? {};
      return {
        raw: { role: "assistant", ...m }, text: m.content ?? "",
        calls: (m.tool_calls ?? []).map((c: any, i: number) => {
          let args: any = {};
          try { args = JSON.parse(c.function.arguments || "{}"); } catch { args = { __bad: String(c.function.arguments).slice(0, 200) }; }
          return { id: c.id || `call_${i}`, name: c.function.name, args };
        }),
      };
    },
  };
}

/** First key found wins. LLM_MODEL overrides the model for any of them. */
export function pickLlm(env: Record<string, string | undefined> = process.env): Llm | null {
  const model = env.LLM_MODEL?.trim();
  if (env.ANTHROPIC_API_KEY) return anthropic(env.ANTHROPIC_API_KEY, model || "claude-sonnet-5-6");
  if (env.GEMINI_API_KEY) return openaiStyle(env.GEMINI_API_KEY, model || "gemini-3.8-flash", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini");
  if (env.LLM_API_KEY && env.LLM_BASE_URL && model) return openaiStyle(env.LLM_API_KEY, model, env.LLM_BASE_URL, "openai");
  return null;
}
