import { findGuide } from "@/lib/guides";
import { guideToMarkdown } from "@/lib/markdown";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const g = await findGuide((await params).slug);
  const u = new URL(req.url);
  const md = u.searchParams.get("format") === "md" || u.pathname.endsWith(".md");
  if (!g) return md ? new Response("No guide for this app yet.\n", { status: 404 }) : Response.json({ message: "No guide for this app yet." }, { status: 404 });
  return md ? new Response(guideToMarkdown(g, u.origin), { headers: { "content-type": "text/markdown; charset=utf-8" } }) : Response.json(g);
}
