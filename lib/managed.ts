import data from "@/data/managed.json";

const key = (s: string) => s.toLowerCase().replace(/\.(com|io|so|app)$/, "").replace(/[^a-z0-9]/g, "");
const set = new Set(data.managed.map(key));

/** Looked up in Composio's own directory, so the model never has to guess it. */
export const isManaged = (name: string) => set.has(key(name));
export const managedInfo = { source: data.source, readOn: data.readOn, managed: data.managedTotal, own: data.ownAppTotal };
