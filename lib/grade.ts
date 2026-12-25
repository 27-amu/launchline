import type { Guide, GuideDraft, Path } from "./schema";

export type Level = "open" | "catch" | "capped" | "apply";

export const LEVELS: Record<Level, { label: string; meaning: string }> = {
  open: { label: "Open", meaning: "Any customer can connect as soon as you set it up." },
  catch: { label: "Open, with a catch", meaning: "No provider review, but something on the customer's side can block it." },
  capped: { label: "Limited until reviewed", meaning: "Works for a few customers now. A provider review lifts the limit." },
  apply: { label: "Apply first", meaning: "The provider must approve you before the first customer can connect." },
};

const ORDER: Level[] = ["open", "catch", "capped", "apply"];

/** The level comes from the gates on the path, so two people reading the same rules get the same answer. */
export function levelOf(path: Path): Level {
  const outside = path.stages.filter((s) => s.reach !== "self" && !s.gate.optional);
  const first = outside[0];
  if (!first) return "open";
  if (first.gate.kind === "application" || (first.gate.kind === "review" && first.reach === "all")) return "apply";
  if (outside.some((s) => s.gate.kind === "review" || s.gate.kind === "application")) return "capped";
  if (outside.some((s) => s.gate.kind === "customer-admin")) return "catch";
  return "open";
}

type Reach = { days: number | null; atLeast: number; admin: boolean; missing: boolean };

/** Add up the provider's waits on the way to the first stage that lets these people in. */
function until(path: Path, reach: "some" | "all"): Reach {
  let days: number | null = 0, atLeast = 0, admin = false;
  for (const s of path.stages) {
    if (s.gate.optional) continue;
    if (s.gate.kind === "customer-admin") admin = true;
    else if (s.gate.kind !== "none") {
      const w = s.gate.wait;
      atLeast += w.days ?? w.atLeast ?? 0;
      days = days === null || w.days === null ? null : days + w.days;
    }
    if (s.reach === "all" || (reach === "some" && s.reach === "some")) return { days, atLeast, admin, missing: false };
  }
  return { days, atLeast, admin, missing: true };
}

const span = (d: number) => (d < 14 ? `${Math.ceil(d)} days` : `${Math.round(d / 7)} weeks`);

function say(r: Reach, none: string): string {
  if (r.missing) return none;
  if (r.days === null) return r.atLeast ? `Over ${span(r.atLeast)}` : "Wait unknown";
  if (r.days > 0) return `Up to ${span(r.days)}`;
  return r.admin ? "When their admin agrees" : "Today";
}

export const waitDays = (p: Path) => until(p, "all").days;
export const firstCustomer = (p: Path) => say(until(p, "some"), "Not on this path");
export const everyone = (p: Path) => say(until(p, "all"), "Not on this path");
export const waitText = everyone;

export function levelsOf(g: Pick<GuideDraft, "paths">): Level[] {
  const set = new Set(g.paths.map(levelOf));
  return ORDER.filter((l) => set.has(l));
}

export function tally(g: Pick<Guide, "claims">) {
  const n = { tested: 0, matched: 0, secondhand: 0, unmatched: 0, estimate: 0 };
  for (const c of g.claims) n[c.status]++;
  return n;
}
