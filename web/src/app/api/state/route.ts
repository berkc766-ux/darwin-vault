import { NextResponse } from "next/server";
import { readState } from "@/lib/state.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await readState(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
