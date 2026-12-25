"use client";
import { useEffect, useMemo, useState } from "react";
import type { CheckedClaim, Guide } from "@/lib/schema";
import { deepLink } from "@/lib/verify";
import { fill, SAMPLE, type Details } from "@/lib/fill";
import { everyone, LEVELS, levelOf } from "@/lib/grade";
import { guideToMarkdown } from "@/lib/markdown";
import { pack } from "@/lib/share";

const WHO = { agent: ["Agent", "An AI agent can do this"], you: ["You", "Needs your account or your decision"], provider: ["Wait", "The provider is working on it"] } as const;
const TAG: Record<CheckedClaim["status"], string> = { tested: "Tested by us", matched: "Provider's page", secondhand: "Second-hand", unmatched: "Not confirmed", estimate: "Our estimate" };

const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

function Copy({ text, children, className = "quiet" }: { text: string | (() => string | Promise<string>); children: string; className?: string }) {
  const [s, set] = useState<"" | "Copied" | "Could not copy">("");
  return (
    <button type="button" className={className} aria-live="polite" onClick={async () => {
      try { await navigator.clipboard.writeText(typeof text === "string" ? text : await text()); set("Copied"); } catch { set("Could not copy"); }
      setTimeout(() => set(""), 1800);
    }}>{s || children}</button>
  );
}

function Refs({ ids, claims }: { ids: string[]; claims: CheckedClaim[] }) {
  const found = ids.map((id) => claims.find((c) => c.id === id)).filter((c): c is CheckedClaim => !!c);
  if (!found.length) return null;
  return <p className="refs">Why we say this: {found.map((c, i) => <span key={c.id}>{i > 0 && ", "}<a href={`#c-${c.id}`}>{TAG[c.status].toLowerCase()} ({claims.indexOf(c) + 1})</a></span>)}</p>;
}

export function GuideView({ guide: g, saved, startPath }: { guide: Guide; saved: boolean; startPath?: string }) {
  const [pathId, setPath] = useState(g.paths.some((p) => p.id === startPath) ? startPath! : g.paths[0].id);
  const [d, setD] = useState<Details>({ app: "", company: "", site: "", redirect: "" });
  const [done, setDone] = useState<string[]>([]);
  const path = g.paths.find((p) => p.id === pathId)!;
  const steps = useMemo(() => g.steps.filter((s) => !s.paths?.length || s.paths.includes(pathId)), [g, pathId]);

  useEffect(() => { setDone(read(`done:${g.slug}`) ?? []); const s = read("details"); if (s) setD((x) => ({ ...x, ...s })); }, [g.slug]);
  const change = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement>) => { const n = { ...d, [k]: e.target.value }; setD(n); keep("details", n); };
  const toggle = (t: string) => { const n = done.includes(t) ? done.filter((x) => x !== t) : [...done, t]; setDone(n); keep(`done:${g.slug}`, n); };

  const link = async () => (saved ? `${location.origin}/g/${g.slug}${pathId === g.paths[0].id ? "" : `?path=${pathId}`}` : `${location.origin}/s#${await pack(g)}`);
  const md = () => guideToMarkdown(g, location.origin, { app: d.app || SAMPLE.app, company: d.company || SAMPLE.company, site: d.site || SAMPLE.site, redirect: d.redirect || SAMPLE.redirect });
  const handoff = () => `Help me get my ${g.name} OAuth app ready for customers. My path: ${path.label}.\n\nWork through the steps in the guide below in order.\n- Do the steps marked "An agent can do this" and show me the result.\n- Stop at steps marked "You need to do this". Tell me exactly what to click or decide, then wait.\n- Never ask me to paste a client secret, password or code into this chat.\n- Open the linked source before you rely on a limit or a wait time, because these change.\n- Treat anything marked "Our estimate", "Second-hand" or "Not confirmed" as a question, not a fact.\n\n${md()}`;
  const level = levelOf(path);
  const n = steps.filter((s) => done.includes(s.title)).length;
  // One short quote for each source is enough. The other links open at the exact passage.
  const quoted = new Set(g.claims.filter((c, i) => c.kind === "sourced" && c.evidence && g.claims.findIndex((x) => x.kind === "sourced" && x.evidence?.url === c.evidence!.url) === i).map((c) => c.id));

  return (
    <>
      <div className="head">
        <h1>{g.name}</h1>
        <p style={{ fontSize: 20, lineHeight: 1.45 }}>{g.summary}</p>
      </div>

      {g.paths.length > 1 && (
        <fieldset className="pick">
          <legend>What should your agent do?</legend>
          <div>{g.paths.map((p) => <label key={p.id}><input type="radio" name="path" checked={p.id === pathId} onChange={() => setPath(p.id)} />{p.label}</label>)}</div>
        </fieldset>
      )}

      <div className="sign"><div>
        <ol className="dest" aria-label="Who can connect, and when">
          {path.stages.map((s) => {
            const w = s.gate.kind === "none" ? "Today" : s.gate.kind === "customer-admin" ? "When their admin agrees" : s.gate.wait.days === 0 ? "Today" : everyone({ ...path, stages: [{ ...s, reach: "all", gate: { ...s.gate, optional: false } }] });
            return (
              <li key={s.name} className={s.gate.optional ? "opt" : ""}>
                <b>{s.name}{s.gate.optional ? " (optional)" : ""}</b><b>{w}</b>
                <span>{s.limit}. {s.gate.text} Your work: {s.gate.handsOn.text.toLowerCase()}.{s.gate.wait.days !== 0 && s.gate.wait.text !== w ? ` Wait: ${s.gate.wait.text.replace(/\.$/, "")}.` : ""}{s.gate.wait.basis === "estimate" && s.gate.wait.days ? " The wait is our estimate." : ""}</span>
              </li>
            );
          })}
        </ol>
      </div></div>

      <div className="stack" style={{ marginTop: 22 }}>
        <p><b className={`lvl lvl-${level}`}>{LEVELS[level].label}.</b> {path.answer}</p>
        <div className="row"><a className="btn" href={g.nextAction.url} target="_blank" rel="noreferrer">{g.nextAction.label}</a><span className="mute small" style={{ flex: "1 1 260px" }}>{g.nextAction.why}</span></div>
      </div>

      <div className="cols">
        <div>
          <section>
            <h2>Do this, in order</h2>
            <p className="mute">{n ? `${n} of ${steps.length} done. ` : ""}Agent steps are safe to hand over. Steps marked You need your account, a decision or a recording.</p>
            <ol className="steps">
              {steps.map((s) => (
                <li key={s.title} className={done.includes(s.title) ? "done" : ""}>
                  <input type="checkbox" checked={done.includes(s.title)} onChange={() => toggle(s.title)} aria-label={`Done: ${s.title}`} />
                  <div className="body">
                    <h3>{s.title}</h3>
                    <p className={`who who-${s.owner}`} title={WHO[s.owner][1]}><i>{WHO[s.owner][0]}</i>{s.time}</p>
                    <p>{s.detail}</p>
                    {s.kit && (() => {
                      const body = fill(s.kit.body, d);
                      const ok = s.kit.kind === "link" && /^https:\/\//.test(body);
                      return (
                        <div className="kit">
                          <header><span>{s.kit.label}</span><span className="row">{ok && <a className="quiet" href={body} target="_blank" rel="noreferrer">Open</a>}<Copy text={body}>Copy</Copy></span></header>
                          <pre tabIndex={0}>{body}</pre>
                        </div>
                      );
                    })()}
                    {s.link && <p><a href={s.link.url} target="_blank" rel="noreferrer">{s.link.label}</a></p>}
                    <Refs ids={s.claims} claims={g.claims} />
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {g.blockers.length > 0 && (
            <section>
              <h2>If you get stuck</h2>
              <dl className="stuck">{g.blockers.map((b) => <div key={b.when}><dt>{b.when}</dt><dd>{b.then}<Refs ids={b.claims} claims={g.claims} /></dd></div>)}</dl>
            </section>
          )}

          {g.unknowns.length > 0 && (
            <section>
              <h2>What we could not confirm</h2>
              <dl className="stuck">{g.unknowns.map((u) => <div key={u.question}><dt>{u.question}</dt><dd>{u.how}</dd></div>)}</dl>
            </section>
          )}
        </div>

        <aside>
          <div className="stack">
            <h2>Do you need your own app?</h2>
            <p className="small">{g.ownApp.text}</p>
            {g.fastLane && <><h3 style={{ fontSize: 17 }}>A possible shortcut</h3><p className="small">{g.fastLane.text}</p><Refs ids={g.fastLane.claims} claims={g.claims} /></>}
          </div>
          <div className="stack">
            <h2>Hand it over</h2>
            <Copy text={handoff} className="btn">Copy for my coding agent</Copy>
            <div className="row"><Copy text={link}>Copy link</Copy><Copy text={md}>Copy as Markdown</Copy></div>
          </div>
          <div className="stack">
            <h2>Your details</h2>
            <p className="mute small">These fill in the links and drafts. They stay in this browser.</p>
            {([["app", "App name"], ["company", "Company"], ["site", "Website"], ["redirect", "Redirect address"]] as const).map(([k, l]) => (
              <label key={k} className="field">{l}<input id={`d-${k}`} value={d[k]} onChange={change(k)} placeholder={SAMPLE[k]} autoComplete="off" /></label>
            ))}
            <p className="mute small">The default redirect address is Composio's. Replace it if you handle sign-in yourself.</p>
          </div>
        </aside>
      </div>

      <section id="evidence">
        <h2>Evidence</h2>
        <p className="mute">{g.origin === "checked"
          ? `Read against the sources on ${g.checkedAt}. Rules change, so open the source before a big decision.`
          : `Written by an agent on ${g.checkedAt}. Code checked that each quote and number is on the page. Nobody has reviewed the guide.`}</p>
        <ol className="claims">
          {g.claims.map((c, i) => (
            <li key={c.id} id={`c-${c.id}`}>
              <span className={`tag tag-${c.status}`}>{i + 1}. {TAG[c.status]}</span>
              <div>
                <p>{c.text}</p>
                {c.evidence && <p className="refs">{quoted.has(c.id) && <>“{c.evidence.quote}” </>}<a href={c.kind === "sourced" ? deepLink(c.evidence) : c.evidence.url} target="_blank" rel="noreferrer">{new URL(c.evidence.url).hostname.replace(/^www\./, "")}</a></p>}
                {c.status !== "matched" && <p className="refs">{c.why}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {g.probes.length > 0 && (
        <section>
          <h2>What we tested</h2>
          <dl className="stuck">{g.probes.map((p) => <div key={p.url}><dt>{p.name}</dt><dd>{p.finding}<p className="refs"><a href={p.url} target="_blank" rel="noreferrer">{p.url.replace("https://", "")}</a></p></dd></div>)}</dl>
        </section>
      )}
    </>
  );
}
