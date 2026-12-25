import type { Guide } from "./schema";
import { fill, SAMPLE, type Details } from "./fill";
import { LEVELS, levelOf, waitText } from "./grade";

const WHO = { agent: "An agent can do this", you: "You need to do this", provider: "Wait for the provider" } as const;
const LABEL = { tested: "Tested by us", matched: "On the provider's page", secondhand: "Second-hand", unmatched: "Not confirmed", estimate: "Our estimate" } as const;

/** The same guide as plain Markdown, for sharing in a repo or handing to a coding agent. */
export function guideToMarkdown(g: Guide, origin: string, d: Details = SAMPLE): string {
  const o: string[] = [];
  const p = (...s: string[]) => o.push(...s);
  p(`# ${g.name}: getting your OAuth app ready for customers`, "", g.summary, "");
  p(`${g.origin === "checked" ? "Library guide. Every claim was read against its source" : "Written live by an agent. Quotes were checked by code, and nobody has reviewed the guide"} on ${g.checkedAt}. ${origin}/g/${g.slug}`, "");
  p("## Do you need your own app?", "", g.ownApp.text, "");
  if (g.fastLane) p(`**Possible shortcut:** ${g.fastLane.text}`, "");
  p("## What it takes", "");
  for (const x of g.paths) {
    p(`### ${x.label}`, "", `**${LEVELS[levelOf(x)].label}.** ${x.answer}`, "", `Wait for a full launch: ${waitText(x)}`, "");
    if (x.scopes.length) p(`Permissions: ${x.scopes.map((s) => `\`${s}\``).join(", ")}`, "");
    x.stages.forEach((s, i) => p(`${i + 1}. **${s.name}${s.gate.optional ? " (optional)" : ""}**: ${s.limit}. To get here: ${s.gate.text} Work: ${s.gate.handsOn.text}. Wait: ${s.gate.wait.text}.`));
    p("");
  }
  p("## Steps", "");
  g.steps.forEach((s, i) => {
    const only = s.paths?.length ? ` Only for: ${s.paths.map((id) => g.paths.find((x) => x.id === id)?.label ?? id).join(", ")}.` : "";
    p(`${i + 1}. **${s.title}** (${WHO[s.owner]}${s.time ? `, ${s.time}` : ""}).${only} ${s.detail}`);
    if (s.link) p(`   [${s.link.label}](${s.link.url})`);
    if (s.kit) p("", ...(s.kit.kind === "link" ? [`   ${s.kit.label}: ${fill(s.kit.body, d)}`] : [`   ${s.kit.label}:`, "", "   ```", ...fill(s.kit.body, d).split("\n").map((l) => `   ${l}`), "   ```"]), "");
  });
  if (g.blockers.length) { p("", "## If you get stuck", ""); g.blockers.forEach((b) => p(`- **${b.when}.** ${b.then}`)); }
  if (g.unknowns.length) { p("", "## What we could not confirm", ""); g.unknowns.forEach((u) => p(`- **${u.question}** ${u.how}`)); }
  p("", "## Evidence", "");
  g.claims.forEach((c) => p(`- [${LABEL[c.status]}] ${c.text}${c.evidence ? ` (${c.evidence.url})` : ""}${c.status === "unmatched" ? ` ${c.why}` : ""}`));
  return o.join("\n") + "\n";
}
