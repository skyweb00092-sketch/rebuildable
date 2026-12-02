export const SITE = {
  name: "Rebuildable",
  url: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  tagline: "How hard is it to rebuild any app?",
  description:
    "Evidence-cited teardowns of popular software: rebuild difficulty, MVP timelines for one developer directing AI coding agents, the hard problems, a suggested stack and open-source starting points. Generate a new teardown live in about a minute.",
  email: "hello@rebuildable.dev",
};

export function hueFor(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return h;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\.(com|io|so|app|dev|ai|co|org|net)(\/.*)?$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function categorySlug(c: string): string {
  return c.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-");
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export const APPROACH_LABEL: Record<string, string> = {
  build: "Build from scratch",
  fork: "Fork open source",
  compose: "Compose services",
  dont: "Moat isn't code",
};
