import { z } from "zod";
import { generate, type Event } from "@/lib/agent/run";
import { pickLlm, LlmError } from "@/lib/agent/llm";
import { pickSearch } from "@/lib/agent/search";
import { allow } from "@/lib/limits";
import { saveGuide } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({
  app: z.string().trim().min(2).max(80).regex(/^[^\n\r<>{}]+$/),
  /** A visitor's own model key, used for this run only. Never stored and never logged. */
  key: z.string().trim().min(20).max(300).regex(/^[\x21-\x7e]+$/).optional(),
});

function friendly(e: unknown, own: boolean): string {
  if (e instanceof LlmError) {
    if (own) return e.status === 429 ? "Your key is out of quota, or the provider is busy. Try again in a minute." : e.status < 500 ? "The model provider refused that key. Check that you copied all of it and that it is active." : "The model provider had a problem. Try again in a minute.";
    console.error(e.message);
    if (e.status === 401 || e.status === 403) return "The model key on this server was refused. The owner needs to check it.";
    if (e.status === 429) return "The model provider is busy or out of quota. Try again in a minute.";
    return "The model provider had a problem. Try again in a minute.";
  }
  if (e instanceof Error && /^The (agent|model)/.test(e.message)) return e.message;
  console.error(e);
  return "Something went wrong while researching. Try again, or use the app's website instead of its name.";
}

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ message: body.error.issues.some((i) => i.path[0] === "key") ? "That does not look like a model key." : "Type the name or website of an app, up to 80 characters." }, { status: 400 });
  const { app, key } = body.data;
  // Anthropic keys start with sk-ant. Anything else is treated as a Gemini key.
  const env = key ? (key.startsWith("sk-ant") ? { ANTHROPIC_API_KEY: key } : { GEMINI_API_KEY: key }) : process.env;
  const llm = pickLlm(env);
  if (!llm) return Response.json({ message: "Live research needs a model key." }, { status: 503 });
  const no = await allow(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local");
  if (no) return Response.json({ message: no }, { status: 429 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      let open = true;
      const send = (e: Event | { t: "ping" }) => { if (open) try { ctl.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { open = false; } };
      const beat = setInterval(() => send({ t: "ping" }), 10_000);
      try {
        const guide = await generate(app, { llm, search: pickSearch(llm, env) }, send);
        send({ t: "guide", guide, saved: await saveGuide(guide) });
      } catch (e) { send({ t: "error", message: friendly(e, Boolean(key)) }); }
      clearInterval(beat);
      if (open) try { ctl.close(); } catch { /* the reader left */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
