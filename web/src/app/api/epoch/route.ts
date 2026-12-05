import { NextResponse } from "next/server";
import { createWalletClient, encodeFunctionData, http, keccak256, parseEventLogs, type TransactionReceipt } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { darwinVaultAbi } from "@/lib/abi";
import { CONTRACT_ADDRESS, monadTestnet, RPC_URL, txUrl } from "@/lib/config";
import { publicClient } from "@/lib/chain.server";
import { fetchEthPrice } from "@/lib/price";
import type { EpochResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MODES = ["live", "crash", "rally"] as const;
type Mode = (typeof MODES)[number];

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  const mode = (MODES as readonly string[]).includes(body.mode ?? "") ? (body.mode as Mode) : null;
  if (!mode) return NextResponse.json({ error: "mode must be live | crash | rally" }, { status: 400 });

  const rawPk = process.env.OPERATOR_PRIVATE_KEY;
  if (!rawPk) return NextResponse.json({ error: "OPERATOR_PRIVATE_KEY not configured" }, { status: 500 });
  const account = privateKeyToAccount((rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as `0x${string}`);
  const wallet = createWalletClient({ account, chain: monadTestnet, transport: http(RPC_URL) });

  try {
    // 1. Price: real spot for "live"; stress scenarios move the last on-chain price.
    const [lastPrice, spot] = await Promise.all([
      publicClient.readContract({ address: CONTRACT_ADDRESS, abi: darwinVaultAbi, functionName: "lastPriceUsd8" }),
      fetchEthPrice().catch(() => null),
    ]);
    let newPrice: bigint;
    let priceSource: string;
    if (mode === "live") {
      if (!spot) return NextResponse.json({ error: "Live price feed unavailable" }, { status: 502 });
      newPrice = BigInt(spot.priceUsd8);
      priceSource = `${spot.source} spot`;
    } else if (mode === "crash") {
      newPrice = (lastPrice * 90n) / 100n;
      priceSource = "last on-chain price × 0.90";
    } else {
      newPrice = (lastPrice * 112n) / 100n;
      priceSource = "last on-chain price × 1.12";
    }

    // 2. Build + sign locally so the send itself is a single RPC round-trip.
    const data = encodeFunctionData({ abi: darwinVaultAbi, functionName: "runEpoch", args: [newPrice, mode] });
    const prepared = await wallet.prepareTransactionRequest({ account, to: CONTRACT_ADDRESS, data, chain: monadTestnet });
    // Small headroom: the child's name length (digits in id/gen) can shift gas slightly.
    const serializedTransaction = await wallet.signTransaction({ ...prepared, gas: (prepared.gas * 115n) / 100n });
    const hash = keccak256(serializedTransaction);

    // 3. Send. Prefer eth_sendRawTransactionSync (EIP-7966): receipt in the same round-trip.
    const t0 = Date.now();
    let receipt: TransactionReceipt;
    let usedSyncRpc = false;
    try {
      receipt = await publicClient.sendRawTransactionSync({ serializedTransaction, timeout: 10_000 });
      usedSyncRpc = true;
    } catch (syncErr) {
      console.warn("[epoch] eth_sendRawTransactionSync unavailable, falling back:", String(syncErr).slice(0, 400));
      try {
        await publicClient.sendRawTransaction({ serializedTransaction });
      } catch (e) {
        // The sync call may already have landed the tx in the mempool.
        if (!/known|already|nonce too low/i.test(String(e))) throw e;
      }
      receipt = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 150, timeout: 30_000 });
    }
    const latencyMs = Date.now() - t0;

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
    const msg = e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
