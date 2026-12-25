import { Guide } from "./schema";

const squeeze = async (data: BodyInit, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Response(data).body!.pipeThrough(s as any)).arrayBuffer());

/** Pack a guide into a link, so sharing works even with no database. */
export async function pack(g: Guide): Promise<string> {
  const bytes = await squeeze(JSON.stringify(g), new CompressionStream("deflate-raw"));
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function unpack(code: string): Promise<Guide | null> {
  try {
    if (code.length > 60_000) return null;
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const text = new TextDecoder().decode(await squeeze(bytes, new DecompressionStream("deflate-raw")));
    if (text.length > 400_000) return null;
    // Anyone can write a link like this, so it never gets to call itself a library guide.
    return { ...Guide.parse(JSON.parse(text)), origin: "live" };
  } catch { return null; }
}
