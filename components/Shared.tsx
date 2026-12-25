"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Guide } from "@/lib/schema";
import { unpack } from "@/lib/share";
import { GuideView } from "./GuideView";

export function Shared() {
  const [g, set] = useState<Guide | null | "loading">("loading");
  useEffect(() => { unpack(location.hash.slice(1)).then(set); }, []);
  if (g === "loading") return <p>Opening the guide.</p>;
  if (!g) return <div className="stack"><h1>This link is incomplete</h1><p>The guide is stored inside the link, and part of it is missing. Ask the sender to copy it again.</p><p><Link href="/">Look up an app instead</Link></p></div>;
  return (
    <>
      <div className="note"><p>This guide came inside the link you opened, so we cannot tell whether someone changed it. Open the sources before you rely on it, or <Link prefetch={false} href={`/new?app=${encodeURIComponent(g.name)}`}>research {g.name} yourself</Link>.</p></div>
      <GuideView guide={g} saved={false} />
    </>
  );
}
