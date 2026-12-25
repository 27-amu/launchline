import { everyone, firstCustomer, LEVELS, levelOf } from "@/lib/grade";
import { library } from "@/lib/guides";

export const dynamic = "force-static";
export const GET = () => Response.json(library.map((g) => ({ slug: g.slug, name: g.name, checkedAt: g.checkedAt, url: `/g/${g.slug}`, markdown: `/g/${g.slug}.md`,
  paths: g.paths.map((p) => ({ id: p.id, label: p.label, level: LEVELS[levelOf(p)].label, firstCustomer: firstCustomer(p), everyone: everyone(p) })) })));
