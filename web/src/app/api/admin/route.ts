import { NextResponse } from "next/server";
import { adminConfigured, isAdmin } from "@/lib/admin.server";

export const dynamic = "force-dynamic";

/** Checks an admin key (sent as `x-admin-key`) without spending anything. */
export async function POST(req: Request) {
  if (!adminConfigured()) return NextResponse.json({ ok: false, error: "ADMIN_SECRET is not set on the server" }, { status: 503 });
  return isAdmin(req) ? NextResponse.json({ ok: true }) : NextResponse.json({ ok: false, error: "Wrong admin password" }, { status: 401 });
}
