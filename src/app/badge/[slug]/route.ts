import { NextResponse } from "next/server";
import { getTeardown } from "@/lib/repo";
import { DIFFICULTY_LABELS, fmtRange, overallScore, tierDays } from "@/lib/scoring";

const COLORS = ["", "#2f8f5b", "#5c8f3a", "#c98b16", "#d95d22", "#c82d39"];

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const raw = (await params).slug;
  const slug = raw.replace(/\.svg$/i, "").toLowerCase();
  const t = await getTeardown(slug);

  const left = t ? `rebuildable · ${t.name}` : "rebuildable";
  const score = t ? overallScore(t) : 0;
  const right = t ? `${score}/5 ${DIFFICULTY_LABELS[score]} · ${fmtRange(tierDays(t, "mvp"), "d")}` : "not listed";
  const color = t ? COLORS[score] : "#666";

  const lw = Math.round(left.length * 6.6 + 18);
  const rw = Math.round(right.length * 6.5 + 18);
  const w = lw + rw;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="22" role="img" aria-label="${esc(left)}: ${esc(right)}">
  <title>${esc(left)}: ${esc(right)}</title>
  <clipPath id="r"><rect width="${w}" height="22" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${lw}" height="22" fill="#1d1a16"/>
    <rect x="${lw}" width="${rw}" height="22" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">
    <text x="${lw / 2}" y="14.5">${esc(left)}</text>
    <text x="${lw + rw / 2}" y="14.5" font-weight="600">${esc(right)}</text>
  </g>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=3600, s-maxage=86400",
      "cross-origin-resource-policy": "cross-origin",
    },
  });
}
