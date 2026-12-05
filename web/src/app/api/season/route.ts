import { NextResponse } from "next/server";
import { encodeFunctionData, formatEther, parseAbi, parseEventLogs, zeroAddress } from "viem";
import { darwinVaultAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain.server";
import { CONTRACT_ADDRESS, txUrl } from "@/lib/config";
import { invalidateState } from "@/lib/state.server";
import { adminConfigured, isAdmin } from "@/lib/admin.server";
import { describeError, sendOperatorTx, TxError, withRetry } from "@/lib/tx.server";
import type { SeasonResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const entropyAbi = parseAbi(["function getFeeV2() view returns (uint128)"]);

/**
 * Start a new season on-chain: retire the current pool, re-seed the 4 founders and, in the same
 * transaction, pay Pyth Entropy for the new season's random seed (revealed ≈1 block later).
 */
export async function POST(req: Request) {
  if (!isAdmin(req)) {
    const error = adminConfigured() ? "Only the admin can start a new season" : "ADMIN_SECRET is not set on the server";
    return NextResponse.json({ error, code: "ADMIN_ONLY" }, { status: 403 });
  }
  try {
    const fee = await withRetry("entropy fee", async () => {
      const entropy = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: darwinVaultAbi,
        functionName: "entropy",
      });
      return entropy === zeroAddress
        ? 0n
        : publicClient.readContract({
            address: entropy,
            abi: entropyAbi,
            functionName: "getFeeV2",
          });
    });
    const data = encodeFunctionData({
      abi: darwinVaultAbi,
      functionName: "startNewSeason",
    });
    const { receipt, hash, latencyMs, usedSyncRpc } = await sendOperatorTx(data, fee);
    invalidateState();
    if (receipt.status !== "success") {
      return NextResponse.json(
        {
          error: "startNewSeason reverted",
          txHash: hash,
          explorerUrl: txUrl(hash),
        },
        { status: 500 },
      );
    }
    const [started] = parseEventLogs({
      abi: darwinVaultAbi,
      logs: receipt.logs,
      eventName: "SeasonStarted",
    });
    const [seed] = parseEventLogs({
      abi: darwinVaultAbi,
      logs: receipt.logs,
      eventName: "SeedRequested",
    });
    const result: SeasonResult = {
      txHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      latencyMs,
      usedSyncRpc,
      explorerUrl: txUrl(receipt.transactionHash),
      season: Number(started?.args.season ?? 0n),
      startEpoch: Number(started?.args.startEpoch ?? 0n),
      seedSequence: Number(seed?.args.sequenceNumber ?? 0n),
      seedFeeMon: Number(formatEther(seed?.args.fee ?? 0n)),
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error("[season] failed:", e);
    const status = e instanceof TxError ? e.status : 500;
    const code = e instanceof TxError ? e.code : undefined;
    return NextResponse.json({ error: describeError(e), code }, { status });
  }
}
