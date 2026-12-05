import "server-only";
import { formatEther, getAbiItem } from "viem";
import { darwinVaultAbi } from "./abi";
import { CONTRACT_ADDRESS, EXPLORER_URL } from "./config";
import { publicClient } from "./chain.server";
import type { OperatorView, StateView } from "./types";

const epochCompleted = getAbiItem({ abi: darwinVaultAbi, name: "EpochCompleted" });
// Epoch → tx hash is immutable, so warm instances never look one up twice.
const txCache = new Map<number, string>();
const TX_LOOKBACK = 12;
const LOG_WINDOW = 100n; // max blocks per getLogs call
let logsBackoffUntil = 0; // after an RPC failure, stop hammering getLogs for a while

/**
 * Resolve tx hashes for epochs not yet cached. Epochs are grouped into ≤100-block windows,
 * so an auto-evolve batch (consecutive blocks) costs a single getLogs call.
 */
async function fillTxHashes(epochs: readonly { epochId: bigint; blockNumber: bigint }[]) {
  const missing = epochs.filter((e) => !txCache.has(Number(e.epochId)));
  if (!missing.length || Date.now() < logsBackoffUntil) return;
  const windows: { from: bigint; to: bigint }[] = [];
  for (const e of missing) {
    const w = windows[windows.length - 1];
    if (w && e.blockNumber - w.from < LOG_WINDOW) w.to = e.blockNumber;
    else windows.push({ from: e.blockNumber, to: e.blockNumber });
  }
  try {
    for (const w of windows) {
      const logs = await publicClient.getLogs({ address: CONTRACT_ADDRESS, event: epochCompleted, fromBlock: w.from, toBlock: w.to });
      for (const l of logs) if (l.args.epoch !== undefined) txCache.set(Number(l.args.epoch), l.transactionHash);
    }
  } catch {
    logsBackoffUntil = Date.now() + 10_000;
  }
}

// The cost of a round is read once per round from its own tx: Monad bills gas limit × price.
const roundCost = new Map<string, number>();
async function readOperator(address: `0x${string}`, lastEpochTx: string | null): Promise<OperatorView | null> {
  try {
    const balance = await publicClient.getBalance({ address });
    if (lastEpochTx && !roundCost.has(lastEpochTx)) {
      const hash = lastEpochTx as `0x${string}`;
      const [tx, receipt] = await Promise.all([publicClient.getTransaction({ hash }), publicClient.getTransactionReceipt({ hash })]);
      roundCost.set(lastEpochTx, Number(formatEther(tx.gas * receipt.effectiveGasPrice)));
    }
    return { address, balanceMon: Number(formatEther(balance)), roundCostMon: lastEpochTx ? (roundCost.get(lastEpochTx) ?? null) : null };
  } catch {
    return null; // the panel hides the gauge rather than showing a wrong number
  }
}

// Short shared cache + in-flight dedupe: concurrent polls/viewers cost one set of RPC calls.
const STATE_TTL_MS = 1500;
let cached: { at: number; value: StateView } | null = null;
let inflight: Promise<StateView> | null = null;

export function invalidateState() {
  cached = null;
}

/** Full vault state straight from Monad Testnet: summary, every agent, every epoch (+ tx hashes). */
export async function readState(): Promise<StateView> {
  if (cached && Date.now() - cached.at < STATE_TTL_MS) return cached.value;
  if (inflight) return inflight;
  inflight = readStateUncached()
    .then((value) => {
      cached = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

async function readStateUncached(): Promise<StateView> {
  const c = { address: CONTRACT_ADDRESS, abi: darwinVaultAbi } as const;
  // Batched into a single Multicall3 eth_call by the client.
  const [summary, agents, epochs, aliveIds, season, seasonStartEpoch, newcomerEvery, owner, entropy, seedSequence, seedReady, seasonSeed] = await Promise.all([
    publicClient.readContract({ ...c, functionName: "getSummary" }),
    publicClient.readContract({ ...c, functionName: "getAllAgents" }),
    publicClient.readContract({ ...c, functionName: "getEpochs" }),
    publicClient.readContract({ ...c, functionName: "getAliveIds" }),
    publicClient.readContract({ ...c, functionName: "season" }),
    publicClient.readContract({ ...c, functionName: "seasonStartEpoch" }),
    publicClient.readContract({ ...c, functionName: "NEWCOMER_EVERY" }),
    publicClient.readContract({ ...c, functionName: "owner" }),
    publicClient.readContract({ ...c, functionName: "entropy" }),
    publicClient.readContract({ ...c, functionName: "seedSequence" }),
    publicClient.readContract({ ...c, functionName: "seedReady" }),
    publicClient.readContract({ ...c, functionName: "seasonSeed" }),
  ]);
  const [epoch, maxGen, lastPrice, totalMon, aliveCount, deadCount] = summary;

  // Each EpochRecord stores its block number, which bounds the getLogs search for its tx.
  await fillTxHashes(epochs.slice(-TX_LOOKBACK));
  const hashByEpoch = new Map(epochs.map((e) => [Number(e.epochId), txCache.get(Number(e.epochId)) ?? null]));
  const lastHash = epochs.length ? (hashByEpoch.get(Number(epochs[epochs.length - 1].epochId)) ?? null) : null;
  const operator = await readOperator(owner, lastHash);

  return {
    contract: CONTRACT_ADDRESS,
    aliveIds: aliveIds.map(Number),
    explorer: EXPLORER_URL,
    operator,
    randomness: { entropy, seedSequence: Number(seedSequence), seedReady, seasonSeed },
    summary: {
      epoch: Number(epoch),
      maxGen: Number(maxGen),
      lastPriceUsd: Number(lastPrice) / 1e8,
      totalMon: formatEther(totalMon),
      aliveCount: Number(aliveCount),
      deadCount: Number(deadCount),
      season: Number(season),
      seasonStartEpoch: Number(seasonStartEpoch),
      newcomerEvery: Number(newcomerEvery),
    },
    agents: agents.map((a) => ({
      id: Number(a.id),
      name: a.name,
      generation: Number(a.generation),
      parentA: Number(a.parentA),
      parentB: Number(a.parentB),
      riskBps: a.riskBps,
      momentumBias: a.momentumBias,
      stopLossBps: a.stopLossBps,
      weight: Number(a.weight),
      cumulativePnlBps: Number(a.cumulativePnlBps),
      lastEpochPnlBps: Number(a.lastEpochPnlBps),
      alive: a.alive,
      bornEpoch: Number(a.bornEpoch),
      eliminatedEpoch: Number(a.eliminatedEpoch),
      origin: a.origin,
      season: Number(a.season),
    })),
    epochs: epochs.map((e) => ({
      epochId: Number(e.epochId),
      priceUsd: Number(e.priceUsd8) / 1e8,
      priceDeltaBps: Number(e.priceDeltaBps),
      eliminatedAgentId: Number(e.eliminatedAgentId),
      spawnedAgentId: Number(e.spawnedAgentId),
      timestamp: Number(e.timestamp),
      blockNumber: Number(e.blockNumber),
      triggerType: e.triggerType,
      txHash: hashByEpoch.get(Number(e.epochId)) ?? null,
      season: Number(e.season),
      newcomer: e.newcomer,
      randomSource: e.randomSource,
    })),
  };
}
