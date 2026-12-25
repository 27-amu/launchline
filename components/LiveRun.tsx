"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Event } from "@/lib/agent/run";
import { type Guide, slugify } from "@/lib/schema";
import { tally } from "@/lib/grade";
import { Ask } from "./Ask";
import { GuideView } from "./GuideView";

type Step = Extract<Event, { t: "step" }>;

export function LiveRun({ app, again, known, needsKey }: { app: string; again: boolean; known: string[]; needsKey: boolean }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [older, setOlder] = useState<{ slug: string; date: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [secs, setSecs] = useState(0);
  const [key, setKey] = useState("");
  const [ask, setAsk] = useState(false);
  const started = useRef(false);

  const run = useCallback(async (own?: string) => {
    if (needsKey && !own) { setOlder(null); setAsk(true); return; }
    setAsk(false); setSteps([]); setError(""); setGuide(null); setOlder(null); setSecs(0); setRunning(true);
    const t0 = Date.now();
    const clock = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    let ended = false;
    try {
      const r = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app, key: own }) });
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.message ?? "The server could not start the research.");
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (rest + value).split("\n");
        rest = lines.pop()!;
        for (const l of lines) {
          if (!l) continue;
          const e = JSON.parse(l) as Event | { t: "ping" };
          if (e.t === "step") setSteps((s) => (s.some((x) => x.id === e.id) ? s.map((x) => (x.id === e.id ? e : x)) : [...s, e]));
          else if (e.t === "guide") { ended = true; setGuide(e.guide); setSaved(e.saved); if (e.saved) history.replaceState(null, "", `/g/${e.guide.slug}`); }
          else if (e.t === "error") { ended = true; setError(e.message); }
        }
      }
      if (!ended) setError("The connection closed before the guide was finished. Try again.");
    } catch (e) { setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Could not reach the server. Check your connection and try again."); }
    clearInterval(clock);
    setRunning(false);
  }, [app, needsKey]);

  useEffect(() => {
    if (!app || started.current) return;
    started.current = true;
    (async () => {
      const slug = slugify(app.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "").replace(/\.(com|app|so|io)$/, ""));
      if (!again) {
        const r = await fetch(`/api/guides/${slug}`).catch(() => null);
        if (r?.ok) { const g = await r.json(); setOlder({ slug: g.slug, date: g.checkedAt }); return; }
      }
      run();
    })();
  }, [app, again, run]);

  if (!app) return <div className="sign"><div><h1>Which app?</h1><p style={{ marginTop: 14 }}>Type any app with an API. An agent reads its docs, tests its sign-in addresses and writes a guide in a few minutes.</p><Ask known={known} /></div></div>;

  const t = guide && tally(guide);
  const log = (
    <ol className="log" aria-live="polite">
      {steps.map((s) => (
        <li key={s.id} className={s.state}>
          <span className="dot" aria-hidden />
          <div className="what">{s.label}{s.state === "warn" && <span className="sr"> (problem)</span>}{s.note && <p className="mute small">{s.note}</p>}</div>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      {!guide && (
        <div className="head">
          <h1>{ask ? `Research ${app} live` : error ? `No guide for ${app} yet` : older ? `There is already a guide for ${app}` : `Researching ${app}`}</h1>
          {!error && !older && !ask && <p className="mute">{running ? `${secs} seconds so far. This usually takes a few minutes, and you can watch each page it opens.` : "Starting."}</p>}
        </div>
      )}
      {older && !running && !guide && <div className="stack"><p>An agent wrote it on {older.date}.</p><div className="row"><Link className="btn" href={`/g/${older.slug}`}>Open the guide</Link><button className="quiet" onClick={() => run()}>Research it again</button></div></div>}
      {error && <div className="stack" role="alert" style={{ marginBottom: 26 }}><p>{error}</p><div className="row"><button className="btn" onClick={() => run(key || undefined)}>Try again</button>{needsKey && <button className="quiet" onClick={() => { setError(""); setAsk(true); }}>Use another key</button>}<Link className="quiet" href="/#library">See finished guides</Link></div></div>}
      {ask && (
        <form className="stack keyform" onSubmit={(e) => { e.preventDefault(); if (key.trim()) run(key.trim()); }}>
          <p>This demo has no model key of its own, so the agent needs yours. A <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Gemini key</a> or an <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Anthropic key</a> works.</p>
          <label className="field" htmlFor="model-key">Gemini or Anthropic key</label>
          <input id="model-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} required minLength={20} />
          <div className="row"><button className="btn">Start the research</button><Link className="quiet" href="/#library">See finished guides</Link></div>
          <p className="mute small">The key goes to this site's server for this run and on to the model provider. It is not saved or logged. Use a key with a spending limit, and delete it afterwards if you like.</p>
        </form>
      )}
      {!guide && log}
      {guide && t && (
        <>
          <div className="note" role="status"><p><b>{t.unmatched > t.matched + t.tested ? "Treat this as a rough draft. Most of it could not be confirmed." : "Written just now, and not reviewed by a person."}</b> {t.matched} claims are backed by the provider's own pages{t.secondhand ? `, ${t.secondhand} by other sites` : ""}{t.tested ? `, ${t.tested} by our own test` : ""}.{t.unmatched ? ` ${t.unmatched} could not be confirmed and ${t.unmatched === 1 ? "is" : "are"} marked.` : ""}{saved ? "" : " Use Copy link to keep it. The link holds the whole guide."}</p></div>
          <details style={{ marginTop: 14 }}><summary>How it was researched ({steps.length} actions, {secs} seconds)</summary>{log}</details>
          <GuideView guide={guide} saved={saved} />
        </>
      )}
    </>
  );
}
