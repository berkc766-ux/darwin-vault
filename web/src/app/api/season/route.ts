import { NextResponse } from "next/server";
import { encodeFunctionData, parseEventLogs } from "viem";
import { darwinVaultAbi } from "@/lib/abi";
import { txUrl } from "@/lib/config";
import { invalidateState } from "@/lib/state.server";
import { describeError, sendOperatorTx, TxError } from "@/lib/tx.server";
import type { SeasonResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Start a new season on-chain: retire the current pool and re-seed the 4 founders. */
export async function POST() {
  try {
    const data = encodeFunctionData({ abi: darwinVaultAbi, functionName: "startNewSeason" });
    const { receipt, hash, latencyMs, usedSyncRpc } = await sendOperatorTx(data);
    invalidateState();
    if (receipt.status !== "success") {
      return NextResponse.json({ error: "startNewSeason reverted", txHash: hash, explorerUrl: txUrl(hash) }, { status: 500 });
    }
    const [started] = parseEventLogs({ abi: darwinVaultAbi, logs: receipt.logs, eventName: "SeasonStarted" });
    const result: SeasonResult = {
      txHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      latencyMs,
      usedSyncRpc,
      explorerUrl: txUrl(receipt.transactionHash),
      season: Number(started?.args.season ?? 0n),
      startEpoch: Number(started?.args.startEpoch ?? 0n),
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error("[season] failed:", e);
    const status = e instanceof TxError ? e.status : 500;
    const code = e instanceof TxError ? e.code : undefined;
    return NextResponse.json({ error: describeError(e), code }, { status });
  }
}
