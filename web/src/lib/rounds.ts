import type { AgentView, EpochView } from "./types";

/**
 * Exact replay of one on-chain round, from chain data only.
 *
 * The contract scores every living agent with integer math on its immutable DNA and the
 * round's recorded price move (DarwinVault._epochPnl), so each creature's result for ANY past
 * round can be recomputed exactly here. Who died and who bred are read straight from the
 * EpochRecord and the child's parent ids, never inferred.
 */

/** Mirror of DarwinVault._epochPnl (Solidity int division truncates toward zero). */
export function epochPnl(a: Pick<AgentView, "momentumBias" | "riskBps" | "stopLossBps">, priceDeltaBps: number): number {
  const aligned = Math.trunc((priceDeltaBps * a.momentumBias) / 100);
  const pnl = Math.trunc((aligned * a.riskBps) / 1000);
  return Math.max(pnl, -a.stopLossBps);
}

export type Round = {
  epoch: EpochView;
  /** Pool slots before the round (the eliminated agent still in its slot). */
  before: number[];
  /** Pool slots after the round (the child sits in the eliminated agent's slot). */
  after: number[];
  /** Each pre-round creature's result for this round, in bps. */
  pnl: Map<number, number>;
  /** Best → worst. Parents first (as chosen on-chain), the eliminated agent last. */
  ranked: number[];
  eliminated: number;
  child: number;
  /** [best, second best], the child's on-chain parentA / parentB. */
  parents: [number, number];
};

export function roundOf(epochId: number, epochs: EpochView[], aliveIds: number[], byId: Map<number, AgentView>): Round | null {
  const desc = [...epochs].sort((x, y) => y.epochId - x.epochId);
  let after = [...aliveIds];
  for (const e of desc) {
    const i = after.indexOf(e.spawnedAgentId);
    if (i < 0) return null; // state is mid-refresh; try again on the next tick
    const before = [...after];
    before[i] = e.eliminatedAgentId;
    if (e.epochId === epochId) {
      const child = byId.get(e.spawnedAgentId);
      if (!child) return null;
      const pnl = new Map<number, number>();
      for (const id of before) {
        const a = byId.get(id);
        if (a) pnl.set(id, epochPnl(a, e.priceDeltaBps));
      }
      const parents: [number, number] = [child.parentA, child.parentB];
      const middle = before.filter((id) => id !== e.eliminatedAgentId && !parents.includes(id));
      return {
        epoch: e,
        before,
        after,
        pnl,
        ranked: [...parents, ...middle, e.eliminatedAgentId],
        eliminated: e.eliminatedAgentId,
        child: e.spawnedAgentId,
        parents,
      };
    }
    after = before;
  }
  return null;
}
