import { z } from "zod";

/** Guides can arrive inside a shared link, so only web addresses are accepted. */
const Web = z.string().url().max(500).regex(/^https?:\/\//i);

/** Where a statement comes from. `quote` must appear word for word on the page at `url`. */
export const Evidence = z.object({
  url: Web,
  quote: z.string().min(3).max(160),
});

/**
 * The author (person or model) may only say "sourced", "tested" or "estimate".
 * The label a reader sees is worked out in lib/verify.ts, never taken from the author.
 */
export const Claim = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,24}$/),
  text: z.string().min(8).max(420),
  kind: z.enum(["sourced", "tested", "estimate"]),
  evidence: Evidence.optional(),
});

export const Time = z.object({
  text: z.string().max(80),
  /** Longest expected calendar days. Null means nobody publishes a number. */
  days: z.number().min(0).max(730).nullable(),
  /** Known part of a wait whose total is not published. */
  atLeast: z.number().min(0).max(730).optional(),
  basis: z.enum(["stated", "estimate", "unknown"]),
});

export const Stage = z.object({
  name: z.string().max(60),
  reach: z.enum(["self", "some", "all"]),
  limit: z.string().max(180),
  gate: z.object({
    kind: z.enum(["none", "switch", "customer-admin", "review", "application"]),
    text: z.string().max(260),
    handsOn: Time,
    wait: Time,
    optional: z.boolean().optional(),
  }),
  claims: z.array(z.string()).default([]),
});

export const Path = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,24}$/),
  label: z.string().max(60),
  scopes: z.array(z.string().max(90)).max(12).default([]),
  answer: z.string().max(360),
  stages: z.array(Stage).min(1).max(4),
});

export const Kit = z.object({
  label: z.string().max(60),
  kind: z.enum(["link", "text"]),
  /** May contain {{app}}, {{company}}, {{site}}, {{redirect}}; add |url to URL-encode. */
  body: z.string().max(4000),
});

export const Step = z.object({
  title: z.string().max(110),
  owner: z.enum(["agent", "you", "provider"]),
  detail: z.string().max(700),
  time: z.string().max(60).optional(),
  link: z.object({ label: z.string().max(60), url: Web }).optional(),
  kit: Kit.optional(),
  paths: z.array(z.string()).optional(),
  claims: z.array(z.string()).default([]),
});

export const Blocker = z.object({
  when: z.string().max(180),
  then: z.string().max(480),
  claims: z.array(z.string()).default([]),
});

export const Unknown = z.object({
  question: z.string().max(260),
  how: z.string().max(320),
});

export const Probe = z.object({
  name: z.string().max(90),
  url: z.string().max(300),
  result: z.enum(["yes", "no", "info"]),
  finding: z.string().max(320),
  at: z.string(),
});

/** What the agent (or a person) writes. */
export const GuideDraft = z.object({
  name: z.string().max(60),
  domain: z.string().max(80),
  officialDomains: z.array(z.string().max(80)).min(1).max(8),
  summary: z.string().max(420),
  ownApp: z.object({
    managed: z.enum(["yes", "no", "unknown"]),
    text: z.string().max(420),
  }),
  fastLane: z.object({ text: z.string().max(420), claims: z.array(z.string()).default([]) }).optional(),
  nextAction: z.object({ label: z.string().max(70), url: Web, why: z.string().max(260) }),
  paths: z.array(Path).min(1).max(3),
  steps: z.array(Step).min(2).max(14),
  blockers: z.array(Blocker).max(8),
  claims: z.array(Claim).min(1).max(30),
  unknowns: z.array(Unknown).max(8),
});

export const Status = z.enum(["tested", "matched", "secondhand", "unmatched", "estimate"]);

export const CheckedClaim = Claim.extend({
  status: Status,
  /** Why it got that status, in words a reader can use. */
  why: z.string(),
});

export const Guide = GuideDraft.extend({
  slug: z.string(),
  origin: z.enum(["checked", "live", "batch"]),
  checkedAt: z.string(),
  claims: z.array(CheckedClaim),
  probes: z.array(Probe),
});

export type Evidence = z.infer<typeof Evidence>;
export type Claim = z.infer<typeof Claim>;
export type CheckedClaim = z.infer<typeof CheckedClaim>;
export type Status = z.infer<typeof Status>;
export type Time = z.infer<typeof Time>;
export type Stage = z.infer<typeof Stage>;
export type Path = z.infer<typeof Path>;
export type Step = z.infer<typeof Step>;
export type Kit = z.infer<typeof Kit>;
export type Probe = z.infer<typeof Probe>;
export type GuideDraft = z.infer<typeof GuideDraft>;
export type Guide = z.infer<typeof Guide>;

export function slugify(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "app";
}
