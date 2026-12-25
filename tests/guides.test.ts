import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";
import { library, notYet, targetTotal } from "../lib/guides";
import { levelOf, waitDays } from "../lib/grade";
import { fill, SAMPLE } from "../lib/fill";
import { guideToMarkdown } from "../lib/markdown";

const level = (slug: string, path: string) => levelOf(library.find((g) => g.slug === slug)!.paths.find((p) => p.id === path)!);

describe("the library", () => {
  it("has no claim that failed its check", () => {
    for (const g of library) expect(g.claims.filter((c) => c.status === "unmatched"), g.name).toEqual([]);
  });
  it("only refers to claims and paths that exist", () => {
    for (const g of library) {
      const ids = new Set(g.claims.map((c) => c.id));
      const paths = new Set(g.paths.map((p) => p.id));
      const used = [...g.steps, ...g.blockers, ...g.paths.flatMap((p) => p.stages), ...(g.fastLane ? [g.fastLane] : [])].flatMap((x) => x.claims);
      expect(used.filter((x) => !ids.has(x)), g.name).toEqual([]);
      expect(g.steps.flatMap((s) => s.paths ?? []).filter((x) => !paths.has(x)), g.name).toEqual([]);
      expect(new Set(g.claims.map((c) => c.id)).size).toBe(g.claims.length);
    }
  });
  it("keeps quotes short, and never calls an unconfirmed wait a stated one", () => {
    for (const g of library) {
      for (const c of g.claims) if (c.evidence) expect(c.evidence.quote.split(/\s+/).length, `${g.name} ${c.id}`).toBeLessThan(15);
      for (const s of g.paths.flatMap((p) => p.stages)) if (s.gate.wait.basis === "stated")
        expect(s.claims.some((id) => g.claims.find((c) => c.id === id)?.status === "matched"), `${g.name} ${s.name}`).toBe(true);
    }
  });
  it("grades by the gates, so one app can be easy and hard", () => {
    expect(level("notion", "public")).toBe("open");
    expect(level("linear", "app")).toBe("catch");
    expect(level("salesforce", "customers")).toBe("catch");
    expect(level("hubspot", "market")).toBe("capped");
    expect(level("slack", "post")).toBe("open");
    expect(level("slack", "read")).toBe("capped");
    expect(level("linkedin", "person")).toBe("open");
    expect(level("linkedin", "pages")).toBe("apply");
  });
  it("says unknown when a provider publishes no time", () => {
    const li = library.find((g) => g.slug === "linkedin")!;
    expect(waitDays(li.paths.find((p) => p.id === "pages")!)).toBeNull();
  });
  it("aims at 100 apps and does not pretend the rest are done", () => {
    expect(targetTotal).toBe(100);
    expect(library.length + notYet.length).toBe(100);
  });
  it("exports Markdown with sources", () => {
    const md = guideToMarkdown(library.find((g) => g.slug === "slack")!, "https://x.test");
    expect(md).toContain("# Slack");
    expect(md).toContain("docs.slack.dev");
  });
});

describe("prepared links and files", () => {
  const kit = (slug: string, label: string) => fill(library.find((g) => g.slug === slug)!.steps.find((s) => s.kit?.label === label)!.kit!.body, { ...SAMPLE, app: "Bob & Co \"Bot\"" });

  it("builds a Linear link whose settings pass Linear's published schema", async () => {
    const { default: schema } = await import("./linear-manifest.schema.json");
    const q = new URL(kit("linear", "Filled-in form link")).searchParams;
    const manifest = { schemaVersion: "1.0.0", distribution: q.get("distribution"), developer: { name: q.get("developer.name") },
      oauth: { client_name: q.get("oauth.client_name"), client_uri: q.get("oauth.client_uri"), redirect_uris: q.getAll("oauth.redirect_uris"), grant_types: q.getAll("oauth.grant_types") } };
    const ajv = new Ajv({ strict: false }); (addFormats as any)(ajv);
    const ok = ajv.validate(schema, manifest);
    expect(ajv.errors).toBeNull();
    expect(ok).toBe(true);
    expect(ajv.validate(schema, { ...manifest, oauth: { ...manifest.oauth, client_name: "Acme for Linear" } })).toBe(false);
  });
  it("builds a Slack link whose manifest is valid JSON when the name has no quotes", () => {
    const body = library.find((g) => g.slug === "slack")!.steps[0].kit!.body;
    const m = JSON.parse(new URL(fill(body, SAMPLE)).searchParams.get("manifest_json")!);
    expect(m.display_information.name).toBe("Acme Agent");
    expect(m.oauth_config.redirect_urls).toEqual([SAMPLE.redirect]);
  });
  it("builds valid HubSpot settings even with awkward names", () => {
    const j = JSON.parse(kit("hubspot", "App settings to adapt"));
    expect(j.config.name).toBe("Bob & Co \"Bot\"");
  });
});
