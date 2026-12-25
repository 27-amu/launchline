import { library } from "@/lib/guides";

export const dynamic = "force-static";
export const GET = () => new Response(`# Launchline

> How long it takes to get an OAuth app ready for real customers, what blocks it, and what to do next. Each claim has a source and a label.

## Guides
${library.map((g) => `- [${g.name}](/g/${g.slug}.md): ${g.summary}`).join("\n")}

## Data
- [All guides as JSON](/api/guides)
`, { headers: { "content-type": "text/plain; charset=utf-8" } });
