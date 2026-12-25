/** What we got wrong, and what the product does differently because of it. */
export const corrections = [
  { app: "LinkedIn", before: "We wrote that company-page access takes up to 30 business days.", after: "That number is on LinkedIn's page, but it is about Ads API upgrades. LinkedIn publishes no wait for company pages, so the guide now says so.", changed: "The live agent has a second check that asks if a passage is about the right product, not only if the words are there." },
  { app: "Xero", before: "We started from an old limit of 25 connections.", after: "Since March 2026 it is 5 on the free plan, 50 on Core and 1,000 on Plus.", changed: "Every number in a claim must appear next to its quote on the page. Memory does not count." },
  { app: "Notion", before: "Notion's docs say public connections must pass a security review, which sounds like a launch blocker.", after: "The review is only for a Marketplace listing. Another Notion page says that no review is needed to connect people.", changed: "Optional gates are marked as optional and do not count toward the wait." },
  { app: "Gmail", before: "On our first read, Google's help pages had no review times.", after: "The times are inside collapsed answers: 2 to 3 business days, 10 business days and 6 weeks.", changed: "The page reader works from the raw page, so collapsed sections are included." },
  { app: "Salesforce", before: "A developer's forum post was labelled as Salesforce's own page, because it is on their domain.", after: "It is now marked as second-hand.", changed: "Forum and community addresses never count as the provider's word." },
];

export const conflicts = [
  { app: "Slack", text: "Two versions of the same notice disagree on whether installs from before May 29, 2025 lost their old rate limits on March 3, 2026. The current method page says they kept them. New apps are not affected." },
  { app: "LinkedIn", text: "One page says that a rejected request needs a new app. The support guide says incomplete requests can be sent again from the same app. It depends on the status you get." },
  { app: "Gmail", text: "One Google page describes assurance levels AL1 and AL2. Its FAQ still talks about Tier 2 and Tier 3." },
  { app: "Linear", text: "The form's docs say that public apps are installable by other workspaces. The agent guide says to submit to the directory for that. We could not settle it without an account." },
];
