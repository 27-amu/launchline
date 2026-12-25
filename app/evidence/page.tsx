import type { Metadata } from "next";
import Link from "next/link";
import { conflicts, corrections } from "@/lib/findings";
import { tally } from "@/lib/grade";
import { library } from "@/lib/guides";

export const metadata: Metadata = { title: "What we checked", description: "What we tested, what we got wrong, and what we could not confirm." };

export default function Page() {
  const sum = library.map(tally).reduce((a, b) => ({ tested: a.tested + b.tested, matched: a.matched + b.matched, secondhand: a.secondhand + b.secondhand, unmatched: a.unmatched + b.unmatched, estimate: a.estimate + b.estimate }));
  const open = library.flatMap((g) => g.unknowns.map((u) => ({ g, u })));
  return (
    <>
      <div className="head">
        <h1>What we checked, and what we got wrong</h1>
        <p style={{ fontSize: 20, lineHeight: 1.45 }}>The {library.length} library guides make {sum.matched + sum.tested + sum.secondhand + sum.estimate} claims. {sum.matched} are backed by the provider&apos;s own pages, {sum.tested} come from our own tests, {sum.secondhand} is second-hand and {sum.estimate} are our estimates of effort.</p>
      </div>

      <section>
        <h2>Mistakes we found in our own drafts</h2>
        <dl className="stuck">{corrections.map((c) => <div key={c.app}><dt>{c.app}</dt><dd>{c.before} {c.after}<p className="refs" style={{ marginTop: 6 }}>What changed: {c.changed}</p></dd></div>)}</dl>
      </section>

      <section>
        <h2>Where official pages disagree</h2>
        <dl className="stuck">{conflicts.map((c) => <div key={c.app}><dt>{c.app}</dt><dd>{c.text}</dd></div>)}</dl>
      </section>

      <section>
        <h2>What we tested</h2>
        <p className="mute">We read public sign-in addresses and checked our prepared links against published formats. We did not create accounts, register apps or submit reviews, so button names and form fields come from the docs.</p>
        <dl className="stuck">{library.flatMap((g) => g.probes.map((p) => <div key={g.slug + p.url}><dt>{g.name}: {p.name.toLowerCase()}</dt><dd>{p.finding}<p className="refs"><a href={p.url} target="_blank" rel="noreferrer">{p.url.replace("https://", "")}</a></p></dd></div>))}</dl>
      </section>

      <section>
        <h2>What we could not confirm</h2>
        <dl className="stuck">{open.map(({ g, u }) => <div key={g.slug + u.question}><dt><Link href={`/g/${g.slug}`}>{g.name}</Link>: {u.question}</dt><dd>{u.how}</dd></div>)}</dl>
      </section>

      <section>
        <h2>What a label means</h2>
        <dl className="stuck">
          <div><dt>Provider&apos;s page</dt><dd>Code found the quoted words on a page the provider wrote, with every number in the claim close to them. For live guides, a second model check also asks if the passage is about the right thing.</dd></div>
          <div><dt>Tested by us</dt><dd>We called a public address ourselves and saved what came back.</dd></div>
          <div><dt>Second-hand</dt><dd>The words are there, but on a forum or another company&apos;s site.</dd></div>
          <div><dt>Our estimate</dt><dd>Our judgement, usually about hands-on time. No provider publishes these.</dd></div>
          <div><dt>Not confirmed</dt><dd>The check failed. It stays visible so you can look into it.</dd></div>
        </dl>
        <p style={{ marginTop: 18 }}>None of this proves that a provider&apos;s page is up to date, or that we understood it. Open the source before you plan a launch around it.</p>
      </section>
    </>
  );
}
