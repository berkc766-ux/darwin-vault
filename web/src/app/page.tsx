import { Terminal } from "@/components/Terminal";
import { readState } from "@/lib/state.server";

export const dynamic = "force-dynamic";

export default async function Page() {
  // Server-render real on-chain state so the terminal is fully populated on first paint.
  const initial = await readState().catch(() => null);
  return <Terminal initial={initial} />;
}
