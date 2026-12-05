import { NextResponse } from "next/server";
import { encodeFunctionData, parseEventLogs } from "viem";
import { darwinVaultAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain.server";
import { CONTRACT_ADDRESS, txUrl } from "@/lib/config";
import { fetchEthPrice } from "@/lib/price";
import { invalidateState } from "@/lib/state.server";
import { describeError, sendOperatorTx, TxError, withRetry } from "@/lib/tx.server";
import type { EpochResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MODES = ["live", "crash", "rally"] as const;
type Mode = (typeof MODES)[number];

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  const mode = (MODES as readonly string[]).includes(body.mode ?? "") ? (body.mode as Mode) : null;
  if (!mode) return NextResponse.json({ error: "mode must be live | crash | rally" }, { status: 400 });

  try {
    // 1. The round's new price: live spot, or the last on-chain price ±shock.
    const { newPrice, priceSource } = await withRetry("price", async () => {
      const [lastPrice, spot] = await Promise.all([
        publicClient.readContract({ address: CONTRACT_ADDRESS, abi: darwinVaultAbi, functionName: "lastPriceUsd8" }),
        mode === "live" ? fetchEthPrice().catch(() => null) : Promise.resolve(null),
      ]);
      if (mode === "live") {
        if (!spot) throw new TxError("Live price feed unavailable", 503);
        return { newPrice: BigInt(spot.priceUsd8), priceSource: `${spot.source} spot` };
      }
      return mode === "crash"
        ? { newPrice: (lastPrice * 90n) / 100n, priceSource: "last on-chain price × 0.90" }
        : { newPrice: (lastPrice * 112n) / 100n, priceSource: "last on-chain price × 1.12" };
    });

    // 2. Sign + send runEpoch (receipt in the same round-trip when the node supports it).
    const data = encodeFunctionData({ abi: darwinVaultAbi, functionName: "runEpoch", args: [newPrice, mode] });
    const { receipt, hash, latencyMs, usedSyncRpc } = await sendOperatorTx(data);
    invalidateState(); // next /api/state read must include this epoch

    if (receipt.status !== "success") {
      return NextResponse.json({ error: "runEpoch reverted", txHash: hash, explorerUrl: txUrl(hash) }, { status: 500 });
    }

    const [done] = parseEventLogs({ abi: darwinVaultAbi, logs: receipt.logs, eventName: "EpochCompleted" });
    const result: EpochResult = {
      txHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      latencyMs,
      usedSyncRpc,
      newPriceUsd: Number(newPrice) / 1e8,
      explorerUrl: txUrl(receipt.transactionHash),
      mode,
      epoch: Number(done?.args.epoch ?? 0n),
      eliminatedId: Number(done?.args.eliminatedAgentId ?? 0n),
      spawnedId: Number(done?.args.spawnedAgentId ?? 0n),
      priceDeltaBps: Number(done?.args.priceDeltaBps ?? 0n),
      priceSource,
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error("[epoch] failed:", e);
    const status = e instanceof TxError ? e.status : 500;
    const code = e instanceof TxError ? e.code : undefined;
    return NextResponse.json({ error: describeError(e), code }, { status });
  }
}
