import { describe, expect, it } from "vitest";
import { checkClaim, deepLink } from "../lib/verify";
import type { Claim } from "../lib/schema";

const url = "https://docs.acme.com/review";
const pages = [{ url, text: "App review\nThe functional review takes up to 10\u00a0weeks for new apps. You\u2019ll need three active installs." }];
const claim = (o: Partial<Claim> & { quote?: string; at?: string }): Claim => ({ id: "x", kind: "sourced", text: o.text ?? "Review takes up to 10 weeks.", evidence: { url: o.at ?? url, quote: o.quote ?? "takes up to 10 weeks" } });
const run = (c: Claim, p = pages) => checkClaim(c, p, ["acme.com"], []);

describe("evidence checks", () => {
  it("accepts a real quote despite odd spaces and quote marks", () => {
    expect(run(claim({})).status).toBe("matched");
    expect(run(claim({ text: "You need 3 installs.", quote: "You'll need three active installs" })).status).toBe("matched");
  });
  it("rejects an invented quote", () => expect(run(claim({ quote: "review takes two days" })).status).toBe("unmatched"));
  it("rejects a right quote with a wrong number", () => {
    const r = run(claim({ text: "Review takes up to 14 weeks.", quote: "functional review takes up to" }));
    expect(r.status).toBe("unmatched");
    expect(r.why).toContain("14");
  });
  it("rejects a page that was never opened", () => expect(run(claim({ at: "https://docs.acme.com/other" })).status).toBe("unmatched"));
  it("labels other people's sites, and forums on the provider's own domain, as second-hand", () => {
    const blog = { url: "https://blog.example.com/a", text: pages[0].text };
    const forum = { url: "https://community.acme.com/t/1", text: pages[0].text };
    expect(run(claim({ at: blog.url }), [blog]).status).toBe("secondhand");
    expect(run(claim({ at: forum.url }), [forum]).status).toBe("secondhand");
  });
  it("does not let a claim call itself tested without a test on record", () => {
    expect(run({ ...claim({}), kind: "tested" }).status).toBe("unmatched");
  });
  it("does not confuse lookalike domains with the provider", () => {
    const fake = { url: "https://notacme.com/a", text: pages[0].text };
    expect(run(claim({ at: fake.url }), [fake]).status).toBe("secondhand");
  });
  it("links to the exact sentence", () => expect(deepLink({ url, quote: "well-known text" })).toBe(`${url}#:~:text=well%2Dknown%20text`));
});
