import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getWatchlist, recentChanges, toggleWatch } from "@/lib/repo";

const COOKIE = "rb_device";

function readOrCreateDevice(req: NextRequest): { id: string; isNew: boolean } {
  const existing = req.cookies.get(COOKIE)?.value;
  if (existing && /^[a-f0-9-]{16,64}$/i.test(existing)) return { id: existing, isNew: false };
  return { id: crypto.randomUUID(), isNew: true };
}

export async function GET(req: NextRequest) {
  const { id, isNew } = readOrCreateDevice(req);
  const slugs = await getWatchlist(id);
  const changes = slugs.length ? await recentChanges(slugs, 30) : [];
  const res = NextResponse.json({ slugs, changes });
  if (isNew) res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}

export async function POST(req: NextRequest) {
  const { id } = readOrCreateDevice(req);
  const body = await req.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug.trim().toLowerCase() : "";
  if (!slug) return NextResponse.json({ error: "Missing slug" }, { status: 400 });
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 120) : undefined;
  const watching = await toggleWatch(id, slug, email);
  const slugs = await getWatchlist(id);
  const res = NextResponse.json({ watching, slugs });
  res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
