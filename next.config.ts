import type { NextConfig } from "next";

const config: NextConfig = {
  async rewrites() {
    // Every guide is also plain Markdown, so a coding agent can read it.
    return [{ source: "/g/:slug.md", destination: "/api/guides/:slug?format=md" }];
  },
};
export default config;
