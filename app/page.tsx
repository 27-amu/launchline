import Link from "next/link";
import { Ask } from "@/components/Ask";
import { everyone, firstCustomer, LEVELS, levelOf } from "@/lib/grade";
import { library, notYet, targetTotal } from "@/lib/guides";
import { managedInfo } from "@/lib/managed";

export default function Home() {
  const rows = library.flatMap((g) => g.paths.map((p, i) => ({ g, p, first: i === 0, last: i === g.paths.length - 1 })));
  return (
    <>
      <div className="sign"><div>
        <h1>It works for you. When will it work for customers?</h1>
        <p style={{ marginTop: 14, fontSize: 19 }}>Look up an app to see how long its OAuth approval takes, what blocks it, and what to do next.</p>
        <Ask known={library.map((g) => g.slug)} />
      </div></div>

      <section id="library">
        <h2>The wait depends on what your agent does</h2>
        <p className="mute">{library.length} guides so far, each claim read against its source. The same app can be open for one job and closed for another.</p>
        <table className="lib">
          <thead><tr><th scope="col">App</th><th scope="col">What your agent does</th><th scope="col">First customer</th><th scope="col">Everyone</th><th scope="col">What to expect</th></tr></thead>
          <tbody>
            {rows.map(({ g, p, first, last }) => (
              <tr key={g.slug + p.id} className={last ? "" : "same"}>
                <td className={first ? "" : "empty"}>{first && <Link href={`/g/${g.slug}`}>{g.name}</Link>}</td>
                <td><Link href={`/g/${g.slug}?path=${p.id}`}>{p.label}</Link></td>
                <td>{firstCustomer(p)}</td>
                <td>{everyone(p)}</td>
                <td className={`lvl lvl-${levelOf(p)}`}>{LEVELS[levelOf(p)].label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Three questions before you register anything</h2>
        <div className="three">
          <div><h3>Do you need your own app?</h3><p>Composio runs a shared OAuth app for {managedInfo.managed} toolkits. For another {managedInfo.own} you have to bring your own. Every guide starts here, because the fastest approval is the one you can skip.</p></div>
          <div><h3>What does your agent really need?</h3><p>One permission can move you from a two-week review to a yearly security assessment. Guides split by the job, so you can choose the lighter path.</p></div>
          <div><h3>What stops customer number 26?</h3><p>Most apps let you connect a few people straight away. The caps come later. Each guide shows where the limit is and what lifts it.</p></div>
        </div>
      </section>

      <section>
        <h2>Not written yet</h2>
        <p className="mute">The goal is {targetTotal} guides. Choose one of these {notYet.length}, or type any other app, and an agent will research it while you watch.</p>
        <ul className="names">{notYet.map((n) => <li key={n}><Link prefetch={false} href={`/new?app=${encodeURIComponent(n)}`}>{n}</Link></li>)}</ul>
      </section>
    </>
  );
}
