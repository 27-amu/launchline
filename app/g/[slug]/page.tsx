import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GuideView } from "@/components/GuideView";
import { everyone } from "@/lib/grade";
import { findGuide } from "@/lib/guides";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ path?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await findGuide((await params).slug);
  if (!g) return { title: "No guide yet" };
  const title = `${g.name} OAuth app: ${everyone(g.paths[0]).toLowerCase()} until everyone can connect`;
  return { title: g.name, description: g.summary, openGraph: { title, description: g.summary }, robots: g.origin === "checked" ? undefined : { index: false } };
}

export default async function Page({ params, searchParams }: Props) {
  const g = await findGuide((await params).slug);
  if (!g) notFound();
  return (
    <>
      <p className="small"><Link href="/#library">All guides</Link></p>
      {g.origin !== "checked" && <div className="note" style={{ marginTop: 14 }}><p>An agent wrote this guide on {g.checkedAt} and nobody has reviewed it. Check the evidence before you rely on it, or <Link prefetch={false} href={`/new?app=${encodeURIComponent(g.name)}&again=1`}>research it again</Link>.</p></div>}
      <GuideView guide={g} saved startPath={(await searchParams).path} />
    </>
  );
}
