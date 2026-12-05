import { NextResponse } from "next/server";
import { fetchEthPrice } from "@/lib/price";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await fetchEthPrice(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
