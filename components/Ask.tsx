"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const slug = (s: string) => s.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "").replace(/\.(com|app|so|io)$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Known apps open at once. Anything else goes to live research. */
export function Ask({ known, initial = "", label = "App name or website" }: { known: string[]; initial?: string; label?: string }) {
  const router = useRouter();
  const [v, set] = useState(initial);
  return (
    <form className="ask" role="search" onSubmit={(e) => {
      e.preventDefault();
      const q = v.trim();
      if (q.length < 2) return;
      router.push(known.includes(slug(q)) ? `/g/${slug(q)}` : `/new?app=${encodeURIComponent(q)}`);
    }}>
      <label htmlFor="app" className="sr">{label}</label>
      <input id="app" name="app" value={v} onChange={(e) => set(e.target.value)} placeholder="Try Gmail, or any app's website" maxLength={80} autoComplete="off" required minLength={2} />
      <button>Look it up</button>
    </form>
  );
}
