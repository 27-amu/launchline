import gmail from "@/data/guides/gmail.json";
import hubspot from "@/data/guides/hubspot.json";
import linear from "@/data/guides/linear.json";
import linkedin from "@/data/guides/linkedin.json";
import notion from "@/data/guides/notion.json";
import salesforce from "@/data/guides/salesforce.json";
import slack from "@/data/guides/slack.json";
import xero from "@/data/guides/xero.json";
import targets from "@/data/targets.json";
import { Guide, slugify } from "./schema";
import { loadSaved } from "./store";

/** Ordered from least to most in the way, so the list itself shows the range. */
export const library: Guide[] = [notion, linear, salesforce, hubspot, xero, slack, gmail, linkedin].map((g) => Guide.parse(g));

export const fromLibrary = (slug: string) => library.find((g) => g.slug === slug) ?? null;
export const findGuide = async (slug: string) => fromLibrary(slug) ?? (await loadSaved(slug));
export const notYet: string[] = targets.filter((t) => !fromLibrary(slugify(t)));
export const targetTotal = targets.length;
