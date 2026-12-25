export type Details = { app: string; company: string; site: string; redirect: string };

export const SAMPLE: Details = {
  app: "Acme Agent",
  company: "Acme",
  site: "https://acme.example",
  // The callback Composio's own guides use. Replace it if you host your own.
  redirect: "https://backend.composio.dev/api/v3/toolkits/auth/callback",
};

/** Fill {{app}}, {{company}}, {{site}}, {{redirect}}. Add |url to encode, |json to escape inside a JSON string. */
export function fill(body: string, d: Details): string {
  return body.replace(/\{\{(app|company|site|redirect)(\|url|\|json)?\}\}/g, (_, k: keyof Details, how?: string) => {
    const v = d[k] || SAMPLE[k];
    if (how === "|url") return encodeURIComponent(v);
    if (how === "|json") return JSON.stringify(v).slice(1, -1);
    return v;
  });
}
