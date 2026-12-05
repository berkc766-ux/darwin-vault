import "server-only";
import { formatEther, getAbiItem } from "viem";
import { darwinVaultAbi } from "./abi";
import { CONTRACT_ADDRESS, EXPLORER_URL } from "./config";
import { publicClient } from "./chain.server";
import type { StateView } from "./types";

const epochCompleted = getAbiItem({ abi: darwinVaultAbi, name: "EpochCompleted" });
// Epoch → tx hash is immutable, so warm instances never look one up twice.
const txCache = new Map<number, string>();
const TX_LOOKBACK = 20;

async function txHashFor(epochId: number, block: bigint): Promise<string | null> {
  const hit = txCache.get(epochId);
  if (hit) return hit;
  try {
    const logs = await publicClient.getLogs({
      address: CONTRACT_ADDRESS,
      event: epochCompleted,
      args: { epoch: BigInt(epochId) },
      fromBlock: block,
      toBlock: block,
    });
    const hash = logs[0]?.transactionHash ?? null;
    if (hash) txCache.set(epochId, hash);
    return hash;
  } catch {
    return null;
  }
}

/** Full vault state straight from Monad Testnet: summary, every agent, every epoch (+ tx hashes). */
export async function readState(): Promise<StateView> {
  const c = { address: CONTRACT_ADDRESS, abi: darwinVaultAbi } as const;
  const [summary, agents, epochs] = await Promise.all([
    publicClient.readContract({ ...c, functionName: "getSummary" }),
    publicClient.readContract({ ...c, functionName: "getAllAgents" }),
    publicClient.readContract({ ...c, functionName: "getEpochs" }),
  ]);
  const [epoch, maxGen, lastPrice, totalMon, aliveCount, deadCount] = summary;

  // Each EpochRecord stores its block number → one 1-block getLogs per epoch finds its tx.
  const recent = epochs.slice(-TX_LOOKBACK);
  const hashes = await Promise.all(recent.map((e) => txHashFor(Number(e.epochId), e.blockNumber)));
  const hashByEpoch = new Map(recent.map((e, i) => [Number(e.epochId), hashes[i]]));

  return {
    contract: CONTRACT_ADDRESS,
    explorer: EXPLORER_URL,
    summary: {
      epoch: Number(epoch),
      maxGen: Number(maxGen),
      lastPriceUsd: Number(lastPrice) / 1e8,
      totalMon: formatEther(totalMon),
      aliveCount: Number(aliveCount),
      deadCount: Number(deadCount),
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
    })),
  };
}
