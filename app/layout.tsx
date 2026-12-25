import type { Metadata, Viewport } from "next";
import "@fontsource-variable/overpass";
import "@fontsource-variable/overpass-mono";
import "./globals.css";
import Link from "next/link";

const base = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(base),
  title: { default: "Launchline: when can customers connect?", template: "%s | Launchline" },
  description: "Look up an app to see how long its OAuth approval takes, what blocks it, and what to do next.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, colorScheme: "light dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="wrap">
          <nav className="top" aria-label="Main">
            <Link href="/" className="brand">Launchline</Link>
            <Link href="/#library">Library</Link>
            <Link href="/evidence">What we checked</Link>
          </nav>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
