import { epochPnl } from "./rounds";
import type { AgentView, EpochView } from "./types";

/**
 * Forward replay of one season from on-chain data: the founders, then every EpochRecord in
 * order. It mirrors the contract's integer maths (PnL, fitness, rebalance), so it recovers the
 * vault shares at every point in time — which the contract only stores for "now". At the end
 * the replayed shares are compared with the live on-chain ones: `matchesChain` is the proof.
 */

const FITNESS_BASE = 4000;
const FITNESS_FLOOR = 250;
const TOTAL = 10_000;

export type Dna = { risk: number; speed: number; armor: number };
export type ReplayPoint = {
  round: number; // 0 = season start
  epochId: number;
  trigger: string;
  deltaBps: number;
  priceUsd: number;
  vaultReturnBps: number; // this round's share-weighted return
  vault: number; // $1000 that followed the creatures' vault shares
  hodl: number; // $1000 that just held ETH
  dna: Dna; // pool average after the round (card scale 1–99)
};
export type Life = {
  id: number;
  slot: number;
  born: number; // season round it appeared in (0 = founder)
  died: number | null; // season round it was eliminated in
  parents: [number, number] | null;
  origin: number;
  cumPnlBps: number;
};
export type Replay = {
  points: ReplayPoint[];
  lives: Life[];
  matchesChain: boolean | null;
};

const ratingOf = (a: AgentView): Dna => ({
  risk: Math.round(((a.riskBps - 500) / 4500) * 98) + 1,
  speed: Math.round((Math.abs(a.momentumBias) / 100) * 98) + 1,
  armor: Math.round(((2500 - a.stopLossBps) / 2300) * 98) + 1,
});
const avgDna = (ids: number[], byId: Map<number, AgentView>): Dna => {
  const ds = ids.map((id) => ratingOf(byId.get(id)!));
  const avg = (k: keyof Dna) => ds.reduce((s, d) => s + d[k], 0) / ds.length;
  return { risk: avg("risk"), speed: avg("speed"), armor: avg("armor") };
};

export function replaySeason(
  season: number,
  agents: AgentView[],
  allEpochs: EpochView[],
  byId: Map<number, AgentView>,
  liveIds: number[] | null, // pass the on-chain pool when replaying the current season
): Replay | null {
  const founders = agents.filter((a) => a.season === season && a.origin === 0).sort((a, b) => a.id - b.id);
  if (founders.length !== 4) return null;
  const epochs = allEpochs.filter((e) => e.season === season).sort((a, b) => a.epochId - b.epochId);
  const startEpoch = founders[0].bornEpoch;

  const pool = founders.map((a) => a.id);
  let weights = [2500, 2500, 2500, 2500];
  const cum = new Map<number, number>(pool.map((id) => [id, 0]));
  const last = new Map<number, number>(pool.map((id) => [id, 0]));
  const fit = (id: number) => Math.max(FITNESS_FLOOR, FITNESS_BASE + cum.get(id)! + last.get(id)!);
  const lives = new Map<number, Life>(
    founders.map((a, slot) => [
      a.id,
      {
        id: a.id,
        slot,
        born: 0,
        died: null,
        parents: null,
        origin: 0,
        cumPnlBps: 0,
      },
    ]),
  );

  // ETH price when the season began: the previous round's price, or (very first round) undone from its delta.
  const prev = allEpochs.filter((e) => e.epochId <= startEpoch).at(-1);
  const startPrice = prev ? prev.priceUsd : epochs[0] ? epochs[0].priceUsd / (1 + epochs[0].priceDeltaBps / 10_000) : 0;

  let vault = 1000;
  const points: ReplayPoint[] = [
    {
      round: 0,
      epochId: startEpoch,
      trigger: "start",
      deltaBps: 0,
      priceUsd: startPrice,
      vaultReturnBps: 0,
      vault,
      hodl: 1000,
      dna: avgDna(pool, byId),
    },
  ];

  for (const e of epochs) {
    const round = e.epochId - startEpoch;
    let ret = 0;
    pool.forEach((id, i) => {
      const pnl = epochPnl(byId.get(id)!, e.priceDeltaBps);
      cum.set(id, cum.get(id)! + pnl);
      last.set(id, pnl);
      ret += (weights[i] * pnl) / TOTAL;
    });
    vault *= 1 + ret / 10_000;

    const slot = pool.indexOf(e.eliminatedAgentId);
    const child = byId.get(e.spawnedAgentId);
    if (slot < 0 || !child) return { points, lives: [...lives.values()], matchesChain: false };
    lives.get(e.eliminatedAgentId)!.died = round;
    const parents: [number, number] | null = e.newcomer ? null : [child.parentA, child.parentB];
    // Solidity: (fit(A) + fit(B)) / 2 on positive ints truncates like Math.trunc.
    const childFit = parents ? Math.trunc((fit(parents[0]) + fit(parents[1])) / 2) : FITNESS_BASE;
    pool[slot] = child.id;
    cum.set(child.id, 0);
    last.set(child.id, 0);
    lives.set(child.id, {
      id: child.id,
      slot,
      born: round,
      died: null,
      parents,
      origin: child.origin,
      cumPnlBps: 0,
    });

    const scores = pool.map((id, i) => (i === slot ? childFit : fit(id)));
    const total = scores.reduce((s, x) => s + x, 0);
    let assigned = 0;
    weights = scores.map((sc, i) => {
      const w = i === 3 ? TOTAL - assigned : Math.trunc((sc * TOTAL) / total);
      assigned += w;
      return w;
    });

    points.push({
      round,
      epochId: e.epochId,
      trigger: e.triggerType,
      deltaBps: e.priceDeltaBps,
      priceUsd: e.priceUsd,
      vaultReturnBps: ret,
      vault,
      hodl: startPrice ? (1000 * e.priceUsd) / startPrice : 1000,
      dna: avgDna(pool, byId),
    });
  }

  for (const l of lives.values()) l.cumPnlBps = cum.get(l.id) ?? 0;
  let matchesChain: boolean | null = null;
  if (liveIds) {
    matchesChain =
      liveIds.length === 4 &&
      liveIds.every((id, i) => {
        const a = byId.get(id);
        return a !== undefined && pool[i] === id && a.weight === weights[i] && a.cumulativePnlBps === cum.get(id);
      });
  }
  return { points, lives: [...lives.values()], matchesChain };
}
