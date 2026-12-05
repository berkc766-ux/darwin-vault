import type { AgentView, EpochView } from "./types";

/**
 * Exact replay of one on-chain round, from chain data only.
 *
 * The contract scores every living agent with integer math on its immutable DNA and the
 * round's recorded price move (DarwinVault._epochPnl), so each creature's result for ANY past
 * round can be recomputed exactly here. Who died, who bred and whether a newcomer arrived are
 * read straight from the EpochRecord and the spawned agent, never inferred.
 */

const SL_MAX = 2500;
const ARMOR_FEE_DIV = 40;

/** Armor is insurance: a tighter stop-loss costs this many bps every round. */
export const armorFee = (stopLossBps: number) => Math.trunc((SL_MAX - stopLossBps) / ARMOR_FEE_DIV);

/** Mirror of DarwinVault._epochPnl (Solidity int division truncates toward zero). */
export function epochPnl(a: Pick<AgentView, "momentumBias" | "riskBps" | "stopLossBps">, priceDeltaBps: number): number {
  const aligned = Math.trunc((priceDeltaBps * a.momentumBias) / 100);
  const pnl = Math.trunc((aligned * a.riskBps) / 1000) - armorFee(a.stopLossBps);
  return Math.max(pnl, -a.stopLossBps);
}

export type Round = {
  epoch: EpochView;
  /** Pool slots before the round (the eliminated agent still in its slot). */
  before: number[];
  /** Pool slots after the round (the replacement sits in the eliminated agent's slot). */
  after: number[];
  /** Each pre-round creature's result for this round, in bps. */
  pnl: Map<number, number>;
  /** Best → worst. In breeding rounds the parents come first (as chosen on-chain); the eliminated agent is always last. */
  ranked: number[];
  eliminated: number;
  /** The replacement: a child, or a newcomer with random DNA. */
  child: number;
  newcomer: boolean;
  /** [best, second best] = the child's on-chain parentA / parentB; null when a newcomer arrived. */
  parents: [number, number] | null;
};

/** Rounds of the current season, oldest first. */
export const seasonEpochs = (epochs: EpochView[], seasonStartEpoch: number) => epochs.filter((e) => e.epochId > seasonStartEpoch);

export function roundOf(
  epochId: number,
  epochs: EpochView[],
  aliveIds: number[],
  byId: Map<number, AgentView>,
  seasonStartEpoch: number,
): Round | null {
  if (epochId <= seasonStartEpoch) return null; // a previous season: its pool no longer maps onto aliveIds
  const desc = seasonEpochs(epochs, seasonStartEpoch).sort((x, y) => y.epochId - x.epochId);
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
      const parents: [number, number] | null = e.newcomer ? null : [child.parentA, child.parentB];
      const rest = before
        .filter((id) => id !== e.eliminatedAgentId && !parents?.includes(id))
        .sort((x, y) => (pnl.get(y) ?? 0) - (pnl.get(x) ?? 0));
      return {
        epoch: e,
        before,
        after,
        pnl,
        ranked: [...(parents ?? []), ...rest, e.eliminatedAgentId],
        eliminated: e.eliminatedAgentId,
        child: e.spawnedAgentId,
        newcomer: e.newcomer,
        parents,
      };
    }
    after = before;
  }
  return null;
}
