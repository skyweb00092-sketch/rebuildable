import { NextRequest, NextResponse } from "next/server";
import { getTeardown } from "@/lib/repo";
import { buildAgentsMd } from "@/lib/kickoff";
import type { Tier } from "@/lib/scoring";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) return NextResponse.json({ error: "Teardown not found" }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const tier = (["core", "mvp", "parity"].includes(sp.get("tier") || "") ? sp.get("tier") : "mvp") as Tier;
  const team = Math.max(1, Math.min(20, Number(sp.get("team") || 1) || 1));
  const selectedIds = sp.get("components")?.split(",").filter(Boolean);
  const md = buildAgentsMd(t, { tier, teamSize: team, selectedIds });
  const filename = sp.get("format") === "claude" ? `CLAUDE-${t.slug}.md` : `AGENTS-${t.slug}.md`;
  return new NextResponse(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
